import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { deleteOperation, fixBalance, updateAccount } from '../src/db/actions'
import { FinanceDb } from '../src/db/db'
import { exportBackup } from '../src/db/backup'
import { parseBackup } from '../src/domain/backup'
import { balanceHistory } from '../src/domain/history'
import { accountBalances, mainBalances, paidBalances, profitOf } from '../src/domain/ledger'
import type { Account, Operation } from '../src/domain/types'

const broker: Account = { id: 'b', name: 'Брокер', currencies: ['USD'], opening: { USD: 1000 }, order: 0, archived: false, group: 'invest', tax: 19 }
const op = (kind: Operation['kind'], ...legs: [string, number][]): Operation => ({
  id: String(legs), kind, date: '2026-12-01', note: '', createdAt: 0, rateApprox: false, parts: [],
  legs: legs.map(([accountId, amount]) => ({ accountId, currency: 'USD', amount })),
})

const usd = (balances: ReturnType<typeof accountBalances>) => balances.get('b')!.get('USD')

it('основная сумма — начальный остаток, переводы и корректировки; оценка — это прибыль', () => {
  const operations = [op('transfer', ['a', -500], ['b', 500]), op('fix', ['b', 300]), op('transfer', ['b', -200], ['a', 200]),
    { ...op('fix', ['b', 50]), correction: true }, { ...op('fix', ['b', 10]), id: 'saldo-1' }]
  const [paid, value] = [usd(paidBalances([broker], operations))!, usd(accountBalances([broker], operations))!]
  expect([paid, value, usd(mainBalances([broker], operations))]).toEqual([1360, 1660, 1360])
  expect(profitOf(value, paid, broker.tax)).toEqual({ profit: 300, afterTax: 1603 })
})

it('вывели всё вместе с прибылью — на счёте ноль, а не минус', () => {
  expect(usd(mainBalances([broker], [op('fix', ['b', 300]), op('transfer', ['b', -1300], ['a', 1300])]))).toBe(0)
})

it('корректировка не трогает введённую стоимость, удаляется целиком и отделена в капитале', async () => {
  const db = new FinanceDb('correction')
  await db.accounts.add(broker)
  const sums = async () => {
    const list = await db.operations.toArray()
    return [usd(paidBalances([broker], list)), usd(accountBalances([broker], list))]
  }
  await fixBalance(db, 'b', { USD: 1100 }, { base: 'USD' })
  expect(await sums()).toEqual([1100, 1100])
  await fixBalance(db, 'b', { USD: 1500 }, { base: 'USD', estimate: true })
  expect(await sums()).toEqual([1100, 1500])
  await fixBalance(db, 'b', { USD: 1200 }, { base: 'USD' })
  expect(await sums()).toEqual([1200, 1500])

  const operations = await db.operations.toArray()
  const month = operations[0].date.slice(0, 7)
  const [point] = balanceHistory({ accounts: [broker], allAccounts: [broker], operations: [...operations, { ...op('fix', ['b', 1]), date: '2020-01-01' }],
    base: 'USD', months: [month], ratesFor: () => undefined })
  expect(point.change).toMatchObject({ total: 500, flow: 0, corrections: 200, fixes: 300, exchange: 0 })
  expect(parseBackup(await exportBackup(db)).data.operations.filter((o) => o.correction)).toHaveLength(2)

  await deleteOperation(db, operations.find((o) => o.correction && o.legs[0].amount === 100 && operations.some((x) => x.feeOf === o.id))!.id)
  expect(await sums()).toEqual([1100, 1500])
  await db.delete()
})

it('с убытка налога нет', () => {
  expect(profitOf(900, 1000, 19)).toEqual({ profit: -100, afterTax: 900 })
  expect(profitOf(1200, 1000)).toEqual({ profit: 200, afterTax: 1200 })
})

it('другая сумма в счёте: начальная остаётся, разница становится записью', async () => {
  const db = new FinanceDb('update')
  await db.accounts.add(broker)
  await updateAccount(db, { ...broker, name: 'Новое имя' }, { USD: 1200 }, { base: 'USD' })
  expect(await db.accounts.get('b')).toMatchObject({ name: 'Новое имя', opening: { USD: 1000 } })
  expect(await db.operations.toArray()).toMatchObject([{ kind: 'fix', correction: true, legs: [{ amount: 200 }] }])
  await updateAccount(db, broker, {}, { base: 'USD' })
  expect(await db.operations.count()).toBe(1)
  // Счёт не сохранился — нет и записи.
  await expect(updateAccount(db, { ...broker, name: ' ' }, { USD: 5 }, { base: 'USD' })).rejects.toThrow('название')
  expect(await db.operations.count()).toBe(1)
  await db.delete()
})
