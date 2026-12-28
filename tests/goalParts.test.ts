import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { importSaldo, type SaldoFile } from '../src/db/saldo'
import { exportBackup, importBackup } from '../src/db/backup'
import { FinanceDb } from '../src/db/db'
import { parseBackup } from '../src/domain/backup'
import { goalMark, goalProgress, partSaved, shortfall } from '../src/domain/goals'
import type { Account, Goal, Operation } from '../src/domain/types'

const goal: Goal = { id: 'g', name: 'Отпуск', target: 100_000, currency: 'USD', accountId: 'b', part: true, saved: 10_000, order: 0 }
const transfer = (id: string, usd: number, mark = 0): Operation => ({
  id, kind: 'transfer', date: '2026-12-01', note: '', createdAt: 0, rateApprox: false, parts: [],
  legs: [{ accountId: 'a', currency: 'USD', amount: -usd }, { accountId: 'b', currency: 'USD', amount: usd }],
  ...(mark ? { goals: [{ goalId: 'g', accountId: 'b', currency: 'USD', amount: mark }] } : {}),
})
const balances = (usd: number) => new Map([['b', new Map([['USD', usd]])]])

it('цели принадлежит отложенное и помеченное, а не весь счёт', () => {
  const operations = [transfer('1', 100_000, 30_000), transfer('2', 500_000), transfer('3', -20_000, -5_000)]
  const p = goalProgress(goal, balances(580_000), undefined, '2026-12', [goal], operations)
  expect(p).toMatchObject({ saved: 35_000, left: 65_000, short: false })
  expect(goalProgress(goal, balances(34_999), undefined, '2026-12', [goal], operations).short).toBe(true)
  // Пометки другого счёта и других целей не считаются.
  expect(partSaved({ ...goal, accountId: 'c' }, operations, undefined)).toBe(10_000)
  expect(partSaved({ ...goal, id: 'x' }, operations, undefined)).toBe(10_000)
})

it('сначала части счёта, остальное — целям на весь счёт по очереди', () => {
  const whole: Goal = { ...goal, id: 'w', part: undefined, saved: 0 }
  const goals = [goal, whole]
  expect(goalProgress(whole, balances(50_000), undefined, '2026-12', goals).saved).toBe(40_000)
  expect(goalProgress(whole, balances(5_000), undefined, '2026-12', goals).saved).toBe(0)
})

it('пометка в чужой валюте считается по курсу, без курса суммы нет', () => {
  const op = { ...transfer('1', 100_000), goals: [{ goalId: 'g', accountId: 'b', currency: 'EUR', amount: 10_000 }] }
  const rates = { date: '2026-12-27', base: 'USD', source: 'frankfurter' as const, rates: { EUR: 0.5 } }
  expect([partSaved(goal, [op], rates), partSaved(goal, [op], undefined)]).toEqual([30_000, null])
})

it('знак пометки — как у движения, больше суммы операции нельзя', () => {
  const [out, into] = transfer('1', 100).legs
  expect([goalMark(goal, into, 30).amount, goalMark(goal, out, 30).amount]).toEqual([30, -30])
  expect(() => goalMark(goal, into, 101)).toThrow('больше')
})

it('если свободных денег не хватает, остальное снимается с цели', () => {
  const g = (has: number, mark = 0, more: Partial<Goal> = {}) => ({ goal: { ...goal, ...more }, has, mark })
  const extras = (...args: Parameters<typeof shortfall>) => shortfall(...args).taken.map((t) => [t.goal.id, t.extra, t.left])
  // На счёте 1000, из них 300 на цель; выводим 800 — с цели уходит 100.
  expect(shortfall(800, 1000, [g(300)])).toMatchObject({ free: 700, taken: [{ extra: 100, left: 200 }] })
  expect(extras(700, 1000, [g(300)])).toEqual([])
  expect(extras(800, 1000, [g(300, 40)])).toEqual([['g', 60, 200]])
  expect(extras(800, 1000, [g(300, 100)])).toEqual([])
  expect(extras(5000, 1000, [g(300)])).toEqual([['g', 300, 0]])
  // Сначала с цели, которая нужна позже.
  expect(extras(900, 1000, [g(300, 0, { id: 'soon', deadline: '2027-01' }), g(150, 0, { id: 'later' })]))
    .toEqual([['later', 150, 0], ['soon', 200, 100]])
})

it('повторный перенос из Saldo и копия не теряют отложенное', async () => {
  const db = new FinanceDb('goal-parts')
  const accounts = ['a', 'b'].map((id, order) => ({ id, name: id, currencies: ['USD'], opening: {}, order, archived: false }) as Account)
  await db.accounts.bulkAdd(accounts)
  await db.operations.bulkAdd([transfer('kept', 100_000, 30_000), transfer('gone', 50_000, 7_000), transfer('less', 9_000, 8_000)])
  await db.goals.add({ ...goal })
  const before = partSaved(goal, await db.operations.toArray(), undefined)
  await importSaldo(db, { accounts, categories: [], operations: [transfer('kept', 100_000), transfer('less', 4_000)], approx: 0, first: false } as unknown as SaldoFile)
  const saved = (await db.goals.get('g'))!
  const operations = await db.operations.toArray()
  expect(operations.map((o) => [o.id, o.goals?.[0].amount])).toEqual([['kept', 30_000], ['less', undefined]])
  expect([before, partSaved(saved, operations, undefined)]).toEqual([55_000, 55_000])

  const other = new FinanceDb('goal-parts-copy')
  await importBackup(other, parseBackup(await exportBackup(db)))
  expect(partSaved((await other.goals.get('g'))!, await other.operations.toArray(), undefined)).toBe(55_000)
  await db.delete()
  await other.delete()
})
