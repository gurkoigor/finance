import { describe, expect, it } from 'vitest'
import { emptyRow, readSplit, rowsOf, splitParts } from '../src/domain/splitDraft'
import type { Operation, RateTable } from '../src/domain/types'

const rates: RateTable = { base: 'USD', date: '2026-12-01', rates: { PLN: 4 }, source: 'frankfurter' }
const input = { total: 10000, currency: 'USD', date: '2026-12-01', rates }
const name = (id: string) => id || 'Без категории'
const row = (categoryId: string, text: string, currency = '') => ({ ...emptyRow(), categoryId, text, currency })

describe('части операции', () => {
  it('пересчитывает часть в другой валюте, остаток пишет без категории', () => {
    const split = readSplit([row('food', '200', 'PLN'), row('home', '30')], input)
    expect(split.rest).toBe(2000)
    expect(splitParts(split, 'USD', name)).toEqual([
      { categoryId: 'food', amount: 5000, entered: { currency: 'PLN', amount: 20000 } },
      { categoryId: 'home', amount: 3000 },
      { categoryId: '', amount: 2000 },
    ])
  })

  it('не пропускает пустую часть, превышение и отсутствие курса', () => {
    expect(() => splitParts(readSplit([row('food', '50'), row('home', '')], input), 'USD', name)).toThrow('Введите сумму: home')
    expect(() => splitParts(readSplit([row('food', '90'), row('home', '20')], input), 'USD', name)).toThrow('Части больше суммы')
    const noRate = readSplit([row('food', '90', 'GBP'), row('home', '20')], input)
    expect(noRate.noRate).toBe('GBP')
    expect(() => splitParts(noRate, 'USD', name)).toThrow('Нет курса GBP')
  })

  it('нетронутую часть старой операции по новому курсу не пересчитывает', () => {
    const operation = {
      id: '1', kind: 'expense', date: '2026-12-01', note: '', createdAt: 1, rateApprox: false,
      legs: [{ accountId: 'a', currency: 'USD', amount: -10000 }],
      parts: [
        { categoryId: 'food', amount: 4830, baseAmount: 4830, entered: { currency: 'PLN', amount: 20000 } },
        { categoryId: 'home', amount: 5170, baseAmount: 5170 },
      ],
    } as Operation
    const rows = rowsOf(operation)
    expect(readSplit(rows, input).parts.map((p) => p.amount)).toEqual([4830, 5170])
    rows[0] = { ...rows[0], text: '100' }
    expect(readSplit(rows, input).parts[0].amount).toBe(2500)
  })
})
