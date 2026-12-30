import { describe, expect, it } from 'vitest'
import { balanceHistory, filterOperations, flowHistory, flowTotals, lastMonths, periodMonths } from '../src/domain/history'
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
    expect(result[3].change).toEqual({ total: -150, flow: -150, opening: 0, transfers: 0, fixes: 0, corrections: 0, exchange: 0 })
  })
  it('по одному счёту переводы показаны отдельно от курса', () => {
    expect(run([accounts[1]])[3].change).toMatchObject({ total: 60, flow: 50, transfers: 10, exchange: 0 })
  })
  it('остатки — по курсу конца месяца, разница показана как курсовая', () => {
    const eur: Account = { ...account('e', 0), currencies: ['EUR'], opening: { EUR: 100_000 } }
    const rate: Record<string, number> = { '2026-10': 1 / 1.05, '2026-11': 1 / 1.05, '2026-12': 1 / 1.1 }
    const result = run([eur], (m) => (rate[m] ? { date: m, base: 'USD', source: 'frankfurter', rates: { EUR: rate[m] } } : undefined),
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
    const found = filterOperations(operations, { kind: 'all', accounts: ['b'], month: '2026-12' })
    expect(found.map((o) => o.kind)).toEqual(['income', 'transfer'])
    expect(flowTotals(found)).toEqual({ income: 50, expense: 0 })
    expect(filterOperations(operations, { kind: 'expense', accounts: null, month: '' })).toHaveLength(1)
  })
  it('по нескольким счетам: перевод между ними не повторяется', () => {
    const by = (accounts: string[] | null) => filterOperations(operations, { kind: 'all', accounts, month: '' })
    const ids = [...new Set(operations.flatMap((o) => o.legs.map((l) => l.accountId)))]
    expect(by(ids)).toEqual(by(null))
    expect(by(['a', 'b'])).toEqual(operations.filter((o) => by(['a']).includes(o) || by(['b']).includes(o)))
  })
})
