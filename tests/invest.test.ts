import { expect, it } from 'vitest'
import { accountBalances, investedIn, profitOf } from '../src/domain/ledger'
import type { Account, Operation } from '../src/domain/types'

const broker: Account = { id: 'b', name: 'Брокер', currencies: ['USD'], opening: { USD: 1000 }, order: 0, archived: false, group: 'invest', tax: 19 }
const op = (kind: Operation['kind'], ...legs: [string, number][]): Operation => ({
  id: String(legs), kind, date: '2026-12-01', note: '', createdAt: 0, rateApprox: false, parts: [],
  legs: legs.map(([accountId, amount]) => ({ accountId, currency: 'USD', amount })),
})

it('вложено — начальный остаток и переводы, новая сумма — это прибыль', () => {
  const operations = [op('transfer', ['a', -500], ['b', 500]), op('fix', ['b', 300]), op('transfer', ['b', -200], ['a', 200])]
  const invested = investedIn(broker, operations).get('USD')!
  const value = accountBalances([broker], operations).get('b')!.get('USD')!
  expect([invested, value]).toEqual([1300, 1600])
  expect(profitOf(value, invested, broker.tax)).toEqual({ profit: 300, afterTax: 1543 })
})

it('с убытка налога нет', () => {
  expect(profitOf(900, 1000, 19)).toEqual({ profit: -100, afterTax: 900 })
  expect(profitOf(1200, 1000)).toEqual({ profit: 200, afterTax: 1200 })
})
