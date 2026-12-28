import { describe, expect, it } from 'vitest'
import { buildOperation } from '../src/domain/entry'
import { checkSplit } from '../src/domain/split'

const own = (amount: number | null) => ({ amount, converted: false })
const converted = (amount: number | null) => ({ amount, converted: true })

describe('разбивка по категориям', () => {
  it('показывает нераспределённое и лишнее, не меняя введённых сумм', () => {
    expect(checkSplit(10_000, [own(7000), own(1000)])).toEqual({ amounts: [7000, 1000], rest: 2000 })
    expect(checkSplit(10_000, [own(10_000), own(3000)])).toEqual({ amounts: [10_000, 3000], rest: -3000 })
    expect(checkSplit(10_000, [own(9999)]).rest).toBe(1)
  })

  it('копейку от округления курса отдаёт пересчитанной части', () => {
    expect(checkSplit(10_000, [converted(5001), own(5000)])).toEqual({ amounts: [5000, 5000], rest: 0 })
    expect(checkSplit(10_000, [converted(5000), own(4000)]).rest).toBe(1000)
  })

  it('не прячет расхождение, пока введены не все суммы', () => {
    expect(checkSplit(10_000, [converted(9999), own(null)])).toEqual({ amounts: [9999, null], rest: 1 })
  })

  it('хранит сумму части в той валюте, в которой её ввели', () => {
    const op = buildOperation({
      id: 'o', date: '2026-12-20', note: '', createdAt: 1, kind: 'expense',
      leg: { accountId: 'a', currency: 'USD', amount: 10_000 },
      parts: [
        { categoryId: 'food', amount: 5000, entered: { currency: 'PLN', amount: 20_000 } },
        { categoryId: '', amount: 5000 },
      ],
    }, { base: 'USD', approx: false })
    expect(op.parts).toEqual([
      { categoryId: 'food', amount: 5000, baseAmount: 5000, entered: { currency: 'PLN', amount: 20_000 } },
      { categoryId: '', amount: 5000, baseAmount: 5000 },
    ])
  })
})
