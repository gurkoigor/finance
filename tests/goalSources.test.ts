import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { deleteAccount, deleteOperation, feeId, saveGoal, saveWithFee } from '../src/db/actions'
import { exportBackup, importBackup } from '../src/db/backup'
import { FinanceDb } from '../src/db/db'
import { importSaldo, type SaldoFile } from '../src/db/saldo'
import { parseBackup } from '../src/domain/backup'
import { goalProgress, partSaved, sourcesOf } from '../src/domain/goals'
import { lastUsedAccount } from '../src/domain/history'
import { accountBalances, monthTotals, paidBalances, potentialBalances, shortage } from '../src/domain/ledger'
import type { Account, Goal, Operation } from '../src/domain/types'

const flat: Goal = {
  id: 'flat', name: 'Квартира', target: 100_000, currency: 'USD', order: 0, deadline: '2028-12',
  accountId: 'house', saved: 0, more: [{ accountId: 'bank', saved: 0 }],
}
const usd = (sums: Record<string, number>) => new Map(Object.entries(sums).map(([id, n]) => [id, new Map([['USD', n]])]))
const amounts = (goal: Goal, sums: Record<string, number>, goals = [goal], operations: Operation[] = []) => {
  const p = goalProgress(goal, usd(sums), undefined, '2026-12', goals, operations)
  return [p.saved, ...p.shares.map((s) => s.amount)]
}
const move = (amount: number, from = 'bank', to = 'house', marks: [string, number][] = []): Operation => ({
  id: 'pay', kind: 'transfer', date: '2026-12-01', note: '', createdAt: 5, rateApprox: false, parts: [],
  legs: [{ accountId: from, currency: 'USD', amount: -amount }, { accountId: to, currency: 'USD', amount }],
  ...(marks.length ? { goals: marks.map(([accountId, n]) => ({ goalId: 'flat', accountId, currency: 'USD', amount: n })) } : {}),
})
const spend = (amount: number): Operation => ({
  id: 'x', kind: 'expense', date: '2026-12-01', note: '', createdAt: 4, rateApprox: false,
  legs: [{ accountId: 'bank', currency: 'USD', amount: -amount }], parts: [{ categoryId: '', amount, baseAmount: amount }],
})
const accounts = ['house', 'bank'].map((id, order) => ({
  id, name: id, currencies: ['USD'], opening: { USD: id === 'bank' ? 50_000 : 0 }, order, archived: false,
}) as Account)

it('цель складывается из всех счетов, платёж между ними её не меняет', () => {
  expect(amounts(flat, { house: 40_000, bank: 15_000 })).toEqual([55_000, 40_000, 15_000])
  expect(amounts(flat, { house: 50_000, bank: 5_000 })).toEqual([55_000, 50_000, 5_000])
  // На одном счёте части нет ни у кого, на другом нет курса — суммы нет.
  expect(goalProgress(flat, new Map([['house', new Map([['EUR', 5]])], ['bank', new Map([['USD', 5]])]]), undefined, '2026-12').saved).toBeNull()
})

it('общий счёт с другой целью: сначала ранняя, и берёт только недостающее', () => {
  const trip: Goal = { id: 'trip', name: 'Отпуск', target: 30_000, currency: 'USD', saved: 0, order: 1, accountId: 'bank' }
  const goals = [flat, trip]
  expect(amounts(flat, { house: 80_000, bank: 25_000 }, goals)).toEqual([100_000, 80_000, 20_000])
  expect(amounts(trip, { house: 80_000, bank: 25_000 }, goals)).toEqual([5_000, 5_000])
  // Отпуск раньше: сначала заполняется он.
  const soon = { ...trip, deadline: '2027-05' }
  expect(amounts(flat, { house: 80_000, bank: 45_000 }, [flat, soon])).toEqual([95_000, 80_000, 15_000])
  expect(amounts(soon, { house: 80_000, bank: 45_000 }, [flat, soon])).toEqual([30_000, 30_000])
})

it('весь счёт и часть другого: пометки считаются по своему счёту', () => {
  const goal: Goal = { ...flat, more: [{ accountId: 'bank', part: true, saved: 20_000 }] }
  const operations = [move(8_000, 'bank', 'house', [['bank', -8_000]])]
  expect(amounts(goal, { house: 8_000, bank: 42_000 }, [goal], operations)).toEqual([20_000, 8_000, 12_000])
  expect(partSaved(goal, operations, undefined, 'bank')).toBe(12_000)
  const p = goalProgress(goal, usd({ house: 8_000, bank: 11_000 }), undefined, '2026-12', [goal], operations)
  expect(p.shares.map((s) => s.short)).toEqual([false, true])
})

it('счета цели сохраняются, уходят в копию и отвязываются при удалении', async () => {
  const db = new FinanceDb('goal-sources')
  await db.accounts.bulkAdd(accounts)
  await expect(saveGoal(db, { ...flat, more: [{ accountId: 'house', saved: 0 }] })).rejects.toThrow('дважды')
  await expect(saveGoal(db, { ...flat, more: [{ accountId: 'bank', saved: -5 }] })).rejects.toThrow('Неверная')
  await saveGoal(db, flat)
  const copy = new FinanceDb('goal-sources-copy')
  await importBackup(copy, parseBackup(await exportBackup(db)))
  expect(await copy.goals.get('flat')).toEqual(flat)
  await deleteAccount(copy, 'house')
  expect(sourcesOf((await copy.goals.get('flat'))!)).toEqual([{ accountId: 'bank', saved: 0 }])
  await deleteAccount(copy, 'bank')
  expect(await copy.goals.get('flat')).toMatchObject({ saved: 0, target: 100_000 })
  expect((await copy.goals.get('flat'))!.accountId).toBeUndefined()
  await db.delete()
  await copy.delete()
})

it('перенос из Saldo возвращает пометку второго счёта в цель', async () => {
  const db = new FinanceDb('goal-sources-saldo')
  await db.accounts.bulkAdd(accounts)
  await saveGoal(db, { ...flat, more: [{ accountId: 'bank', part: true, saved: 20_000 }] })
  await db.operations.add(move(8_000, 'bank', 'house', [['bank', -8_000]]))
  await importSaldo(db, { accounts, categories: [], operations: [], approx: 0, first: false } as unknown as SaldoFile)
  expect((await db.goals.get('flat'))!.more).toEqual([{ accountId: 'bank', part: true, saved: 12_000 }])
  await db.delete()
})

it('комиссия — расход, который живёт вместе с переводом', async () => {
  const db = new FinanceDb('transfer-fee')
  await db.accounts.bulkAdd(accounts)
  await saveWithFee(db, move(10_000), { ...spend(15), createdAt: 9 })
  let operations = await db.operations.toArray()
  const balances = accountBalances(accounts, operations)
  expect([balances.get('bank')!.get('USD'), balances.get('house')!.get('USD')]).toEqual([39_985, 10_000])
  expect(monthTotals('2026-12', operations)).toEqual({ income: 0, expense: 15 })
  // Счёт комиссии не подставляется в следующую трату.
  expect(lastUsedAccount(operations, accounts)).toBeUndefined()
  // При правке возвращаются и перевод, и комиссия.
  expect(shortage(accounts[1], operations, { currency: 'USD', amount: 50_000 }, 'pay')).toBeNull()
  expect(parseBackup(await exportBackup(db)).data.operations.find((o) => o.feeOf)?.id).toBe(feeId('pay'))

  await saveWithFee(db, move(10_000), spend(20))
  expect(monthTotals('2026-12', await db.operations.toArray()).expense).toBe(20)
  await saveWithFee(db, move(10_000))
  expect(await db.operations.count()).toBe(1)
  await saveWithFee(db, move(10_000), spend(20))
  await deleteOperation(db, 'pay')
  operations = await db.operations.toArray()
  expect(operations).toEqual([])
  await db.delete()
})

it('новая оценка квартиры и инвестиций не двигает цель', () => {
  const property = { ...accounts[0], group: 'property' as const, opening: { USD: 40_000 } }
  const invest = { ...accounts[1], group: 'invest' as const }
  const fix = (accountId: string): Operation => ({ ...spend(0), id: accountId, kind: 'fix', legs: [{ accountId, currency: 'USD', amount: 7_000 }], parts: [] })
  const operations = [move(10_000), fix('house'), fix('bank')]
  const of = (balances: ReturnType<typeof accountBalances>) => ['house', 'bank'].map((id) => balances.get(id)!.get('USD'))
  expect(of(accountBalances([property, invest], operations))).toEqual([57_000, 47_000])
  expect(of(paidBalances([property, invest], operations))).toEqual([50_000, 40_000])
})

it('потенциал: цель по текущей стоимости инвестиций за вычетом налога, часть счёта растёт вместе с ним', () => {
  const invest = { ...accounts[1], group: 'invest' as const, tax: 20 }
  const worth = (amount: number): Operation => ({ ...spend(0), id: 'w', kind: 'fix', legs: [{ accountId: 'bank', currency: 'USD', amount }], parts: [] })
  const whole: Goal = { id: 'w', name: 'Весь', target: 100_000, currency: 'USD', order: 1, accountId: 'bank', saved: 0 }
  const part: Goal = { ...whole, id: 'p', name: 'Часть', order: 0, part: true, saved: 10_000 }
  const saved = (change: number) => {
    const potential = potentialBalances([accounts[0], invest], [worth(change)], 'USD')
    return [potential.growth.has('house'), ...[part, whole].map((g) => goalProgress(g, potential.balances, undefined, '2026-12', [part, whole], [], potential).saved)]
  }
  // Вложено 500 $, прибыль 100 $, налог 20 $: 580 $, из них пятая часть — цели с частью счёта.
  expect(saved(10_000)).toEqual([false, 11_600, 46_400])
  // С убытка налога нет.
  expect(saved(-10_000)).toEqual([false, 8_000, 32_000])
  expect(potentialBalances([accounts[0], invest], [], 'USD').growth.size).toBe(0)
})

it('потенциал меняет только доли с инвестиций: наличные остаются в той же цели', () => {
  const cash = { ...accounts[0], opening: { USD: 28_000 }, group: 'cash' as const }
  const invest = { ...accounts[1], group: 'invest' as const, opening: { USD: 50_000 } }
  const worth: Operation = { ...spend(0), id: 'w', kind: 'fix', legs: [{ accountId: 'bank', currency: 'USD', amount: 40_000 }], parts: [] }
  const first: Goal = { id: '1', name: 'Первая', target: 80_000, currency: 'USD', order: 0, saved: 0, deadline: '2027-01', accountId: 'bank', more: [{ accountId: 'house', saved: 0 }] }
  const second: Goal = { ...first, id: '2', name: 'Вторая', deadline: '2028-01' }
  const goals = [first, second]
  const potential = potentialBalances([cash, invest], [worth], 'USD')
  const shares = (goal: Goal, ahead: boolean) => (ahead
    ? goalProgress(goal, potential.balances, undefined, '2026-12', goals, [], potential)
    : goalProgress(goal, potential.paid, undefined, '2026-12', goals)).shares.map((s) => s.amount)
  expect([shares(first, false), shares(second, false)]).toEqual([[50_000, 28_000], [0, 0]])
  // Инвестиции выросли до 900 $: первой хватает 520 $ сверх наличных, остальное достаётся второй.
  expect([shares(first, true), shares(second, true)]).toEqual([[52_000, 28_000], [38_000, 0]])
})
