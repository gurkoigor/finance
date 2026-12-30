import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { fixBalance, saveAccount } from '../src/db/actions'
import { FinanceDb } from '../src/db/db'
import { accountBalances, totalsByMonth } from '../src/domain/ledger'

let db: FinanceDb
beforeEach(async () => {
  db = new FinanceDb(`correction-${Math.random()}`)
  await saveAccount(db, {
    id: 'a', name: 'Карта', currencies: ['USD', 'EUR'], opening: { USD: 10000, EUR: 0 }, order: 0, archived: false, group: 'bank',
  })
})
const rates = { date: '2026-12-01', rates: { USD: 1, EUR: 0.9 } } as never
const result = async () => {
  const operations = await db.operations.toArray()
  const own = accountBalances(await db.accounts.toArray(), operations).get('a')!
  return { kinds: operations.map((o) => o.kind), own, flows: [...totalsByMonth(operations).values()].filter((t) => t.income || t.expense) }
}

test('Смена валюты счёта — корректировка, а не расход и возврат', async () => {
  await fixBalance(db, 'a', { USD: 0, EUR: 9000 }, { base: 'USD', rates })
  const { kinds, own, flows } = await result()
  expect(kinds).toEqual(['fix', 'fix'])
  expect([own.get('USD'), own.get('EUR')]).toEqual([0, 9000])
  expect(flows).toEqual([])
})

test('Забытый расход идёт в бюджет, а прибавка — никогда', async () => {
  await fixBalance(db, 'a', { USD: 8000 }, { base: 'USD', rates, spent: true })
  await fixBalance(db, 'a', { USD: 9000 }, { base: 'USD', rates, spent: true })
  const { kinds, own, flows } = await result()
  expect(kinds.sort()).toEqual(['expense', 'fix'])
  expect(own.get('USD')).toBe(9000)
  expect(flows).toMatchObject([{ income: 0, expense: 2000 }])
})
