import { describe, expect, it } from 'vitest'
import { categoryRows } from '../src/domain/budget'
import { buildOperation } from '../src/domain/entry'
import { accountBalances, isRefund, monthTotals, topCategories, validateOperation } from '../src/domain/ledger'
import { readSplit, rowsOf } from '../src/domain/splitDraft'
import type { Account, Category, Operation } from '../src/domain/types'

const account: Account = { id: 'a', name: 'Карта', currencies: ['USD'], opening: { USD: 1000 }, order: 0, archived: false }
const food: Category = { id: 'food', name: 'Продукты', kind: 'expense', order: 0 }
const buy = (id: string, amount: number, refund: boolean, previous?: Operation) => buildOperation({
  id, date: '2026-12-05', note: '', createdAt: 0, kind: 'expense', refund,
  leg: { accountId: 'a', currency: 'USD', amount }, parts: [{ categoryId: 'food', amount }],
}, { base: 'USD', approx: false, previous })

describe('возврат и новая сумма', () => {
  const back = buy('2', 300, true)
  const operations = [buy('1', 800, false), back]
  it('возврат пополняет счёт и уменьшает расход, а не увеличивает доход', () => {
    expect(isRefund(back)).toBe(true)
    expect(operations.flatMap((o) => validateOperation(o, [account]))).toEqual([])
    expect(accountBalances([account], operations).get('a')!.get('USD')).toBe(500)
    expect(monthTotals('2026-12', operations)).toEqual({ income: 0, expense: 500 })
    expect(categoryRows('2026-12', operations, [food], [])[0].spent).toBe(500)
    expect(topCategories('2026', operations).top).toEqual([{ categoryId: 'food', amount: 500 }])
  })
  it('при правке суммы показаны без минуса, повторное сохранение ничего не меняет', () => {
    const parts = [{ ...back.parts[0], amount: -100 }, { ...back.parts[0], amount: -200 }]
    const rows = rowsOf({ ...back, parts })
    expect(rows[0].text).toBe('1,00')
    expect(readSplit(rows, { total: 300, currency: 'USD', date: back.date }).parts.map((p) => p.amount)).toEqual([100, 200])
    expect(buy('2', 300, true, back)).toEqual(back)
    expect(buy('2', 300, false, back).parts[0]).toMatchObject({ amount: 300, baseAmount: 300 })
  })
  it('новая сумма инвестиций не доход и не расход', () => {
    const fix: Operation = { id: '3', kind: 'fix', date: '2026-12-06', note: '', createdAt: 0, rateApprox: false, parts: [],
      legs: [{ accountId: 'a', currency: 'USD', amount: -200 }] }
    expect(validateOperation(fix, [account])).toEqual([])
    expect(accountBalances([account], [...operations, fix]).get('a')!.get('USD')).toBe(300)
    expect(monthTotals('2026-12', [...operations, fix])).toEqual({ income: 0, expense: 500 })
  })
})
