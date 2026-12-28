import { describe, expect, it } from 'vitest'
import { balanceHistory, filterOperations, frequentCategories, flowHistory, flowTotals, lastMonths, periodMonths } from '../src/domain/history'
import type { Account, Operation } from '../src/domain/types'

const account = (id: string, opening: number): Account =>
  ({ id, name: id, currencies: ['USD'], opening: { USD: opening }, order: 0, archived: false })
const operation = (date: string, kind: 'income' | 'expense', accountId: string, amount: number): Operation => ({
  id: date + kind + accountId, kind, date, note: '', createdAt: 0, rateApprox: false,
  legs: [{ accountId, currency: 'USD', amount: kind === 'income' ? amount : -amount }],
  parts: [{ categoryId: '', amount, baseAmount: amount }],
})
const transfer: Operation = {
  id: 't', kind: 'transfer', date: '2026-12-02', note: '', createdAt: 0, rateApprox: false, parts: [],
  legs: [{ accountId: 'a', currency: 'USD', amount: -10 }, { accountId: 'b', currency: 'USD', amount: 10 }],
}
const operations = [
  operation('2026-10-05', 'income', 'a', 500), operation('2026-12-01', 'expense', 'a', 200),
  operation('2026-12-03', 'income', 'b', 50), transfer,
]
const months = lastMonths('2026-12', 4)

it('быстрый выбор — сначала категории с планом, затем частые, затем по порядку', () => {
  const category = (id: string, order: number, kind: 'expense' | 'income' = 'expense') => ({ id, name: id, kind, order })
  const spent = (day: string, categoryId: string): Operation =>
    ({ ...operation(day, 'expense', 'a', 1), parts: [{ categoryId, amount: 1, baseAmount: 1 }] })
  const list = [spent('2026-12-01', 'food'), spent('2026-12-02', 'food'), spent('2026-12-03', 'car'), spent('2026-12-04', '')]
  const all = [category('rent', 0), category('car', 1), category('food', 2), category('pay', 3, 'income')]
  expect(frequentCategories(list, all, 'expense').map((c) => c.id)).toEqual(['food', 'car', 'rent'])
  const plan = (categoryId: string, amount: number, month = '2026-12') => ({ month, categoryId, amount })
  const plans = [plan('rent', 100), plan('car', 0), plan('food', 900, '2026-11'), plan('pay', 5)]
  expect(frequentCategories(list, all, 'expense', plans).map((c) => c.id)).toEqual(['rent', 'food', 'car'])
  expect(frequentCategories(list, all, 'expense', plans, 1).map((c) => c.id)).toEqual(['rent'])
})

describe('по месяцам', () => {
  it('месяцы переходят через год', () => {
    expect(lastMonths('2027-02', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
  })
  const accounts = [account('a', 100), account('b', 0)]
  const run = (chosen: Account[], rates: Parameters<typeof balanceHistory>[0]['ratesFor'] = () => undefined,
    all = accounts, ops = operations) =>
    balanceHistory({ accounts: chosen, allAccounts: all, operations: ops, base: 'USD', months, ratesFor: rates })

  it('баланс на конец месяца, до первой операции пусто', () => {
    const result = run(accounts)
    expect(result.map((p) => p.balance)).toEqual([null, 600, 600, 450])
    expect(result[3].change).toEqual({ total: -150, flow: -150, opening: 0, transfers: 0, fixes: 0, exchange: 0 })
  })
  it('по одному счёту переводы показаны отдельно от курса', () => {
    expect(run([accounts[1]])[3].change).toMatchObject({ total: 60, flow: 50, transfers: 10, exchange: 0 })
  })
  it('остатки — по курсу конца месяца, разница показана как курсовая', () => {
    const eur: Account = { ...account('e', 0), currencies: ['EUR'], opening: { EUR: 100_000 } }
    const rate: Record<string, number> = { '2026-10': 1 / 1.05, '2026-11': 1 / 1.05, '2026-12': 1 / 1.1 }
    const result = run([eur], (m) => (rate[m] ? { date: m, base: 'USD', source: 'manual', rates: { EUR: rate[m] } } : undefined),
      [eur], [operation('2026-10-01', 'income', 'x', 1)])
    expect(result.map((p) => p.balance)).toEqual([null, 105_000, 105_000, 110_000])
    expect(result[3].change).toMatchObject({ total: 5_000, flow: 0, exchange: 5_000 })
  })
  it('без курса месяц пустой, а не заниженный', () => {
    const eur: Account = { ...account('e', 0), currencies: ['EUR'], opening: { EUR: 100 } }
    expect(run([eur], () => undefined, [eur], operations).map((p) => p.noRate)).toEqual([false, true, true, true])
  })
  it('новый счёт не появляется задним числом', () => {
    const fresh = { ...account('c', 70), openingDate: '2026-12-20' }
    const all = [...accounts, fresh]
    const result = run(all, undefined, all)
    expect(result.map((p) => p.balance)).toEqual([null, 600, 600, 520])
    expect(result[3].change).toMatchObject({ total: -80, flow: -150, opening: 70, exchange: 0 })
  })
  it('доходы и расходы без переводов', () => {
    expect(flowHistory(operations, months)).toEqual({ income: [null, 500, null, 50], expense: [null, null, null, 200] })
  })
})

describe('периоды', () => {
  it('этот год и всё время', () => {
    expect(periodMonths('year', '2027-02', operations)).toEqual(['2027-01', '2027-02'])
    expect(periodMonths('all', '2026-12', operations)).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(periodMonths('all', '2026-12', [])).toEqual(['2026-12'])
    expect(periodMonths('3', '2027-01', [])).toEqual(['2026-11', '2026-12', '2027-01'])
  })
})

describe('фильтр операций', () => {
  it('по виду, счёту и месяцу вместе', () => {
    const found = filterOperations(operations, { kind: 'all', accountId: 'b', month: '2026-12' })
    expect(found.map((o) => o.kind)).toEqual(['income', 'transfer'])
    expect(flowTotals(found)).toEqual({ income: 50, expense: 0 })
    expect(filterOperations(operations, { kind: 'expense', accountId: '', month: '' })).toHaveLength(1)
  })
})
