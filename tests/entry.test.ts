import { describe, expect, it } from 'vitest'
import { buildOperation, type Draft } from '../src/domain/entry'
import { validateOperation } from '../src/domain/ledger'
import { amountToInput, parseAmount } from '../src/domain/money'
import type { Account, RateTable } from '../src/domain/types'

const card: Account = { id: 'a', name: 'Карта', currencies: ['UAH', 'USD'], opening: {}, order: 0, archived: false }
const rates: RateTable = { date: '2026-12-20', base: 'USD', rates: { UAH: 40, EUR: 0.8 }, source: 'frankfurter' }
const common = { id: 'o', date: '2026-12-20', note: ' чек ', createdAt: 1 }

const purchase: Draft = {
  ...common,
  kind: 'expense',
  leg: { accountId: 'a', currency: 'UAH', amount: 100_000 },
  original: { currency: 'EUR', amount: 2000 },
  parts: [
    { categoryId: 'food', budgetId: 'family', amount: 1500 },
    { categoryId: 'other', amount: 500 },
  ],
}

describe('ввод операции', () => {
  it('раскладывает покупку в другой валюте по частям без потери копеек', () => {
    const op = buildOperation(purchase, { base: 'USD', rates, approx: false })
    expect(op.legs[0].amount).toBe(-100_000)
    expect(op.original).toEqual({ currency: 'EUR', amount: 2000 })
    expect(op.parts.map((p) => [p.amount, p.originalAmount, p.baseAmount]))
      .toEqual([[75_000, 1500, 1875], [25_000, 500, 625]])
    expect(validateOperation(op, [card])).toEqual([])
  })

  it('не пересчитывает сумму в основной валюте при правке без смены сумм', () => {
    const first = buildOperation(purchase, { base: 'USD', rates, approx: true })
    const edited = buildOperation(
      { ...purchase, note: 'другое' },
      { base: 'USD', rates: { ...rates, rates: { UAH: 50 } }, approx: false, previous: first },
    )
    expect(edited.parts.map((p) => p.baseAmount)).toEqual([1875, 625])
    expect(edited.rateApprox).toBe(true)
  })

  it('отказывает без курса и при несходящейся разбивке', () => {
    expect(() => buildOperation(purchase, { base: 'USD', approx: false })).toThrow('Нет курса')
    expect(() => buildOperation({ ...purchase, original: undefined }, { base: 'USD', rates, approx: false }))
      .toThrow('не равна')
  })

  it('принимает расход без категории', () => {
    const op = buildOperation(
      { ...purchase, original: undefined, parts: [{ categoryId: '', amount: 100_000 }] },
      { base: 'USD', rates, approx: false },
    )
    expect(validateOperation(op, [card])).toEqual([])
  })

  it('строит обмен с двумя суммами внутри счёта', () => {
    const op = buildOperation(
      {
        ...common, kind: 'transfer',
        from: { accountId: 'a', currency: 'UAH', amount: 4100 },
        to: { accountId: 'a', currency: 'USD', amount: 100 },
      },
      { base: 'USD', approx: false },
    )
    expect(op.legs.map((l) => l.amount)).toEqual([-4100, 100])
    expect(validateOperation(op, [card])).toEqual([])
  })

  it('возвращает сумму в поле ввода без потерь', () => {
    for (const amount of [0, 5, -123456789]) expect(parseAmount(amountToInput(amount, 'UAH'), 'UAH')).toBe(amount)
    expect(amountToInput(500, 'JPY')).toBe('500')
  })
})
