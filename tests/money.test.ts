import { describe, expect, it } from 'vitest'
import { allocate, convertAmount, formatAmount, parseAmount } from '../src/domain/money'

describe('parseAmount', () => {
  it('разбирает ввод с пробелами и запятой', () => {
    expect(parseAmount('1 234,56', 'UAH')).toBe(123456)
    expect(parseAmount('0.1', 'USD')).toBe(10)
    expect(parseAmount('-5', 'EUR')).toBe(-500)
    expect(parseAmount('500', 'JPY')).toBe(500)
    expect(parseAmount('0,00000001', 'BTC')).toBe(1)
  })
  it('отклоняет мусор и лишние знаки', () => {
    for (const bad of ['', '.', 'abc', '1,234', '1.2.3']) expect(parseAmount(bad, 'UAH')).toBeNull()
  })
})

describe('formatAmount', () => {
  it('форматирует без плавающей точки', () => {
    expect(formatAmount(-123456705, 'UAH')).toBe('−1\u00a0234\u00a0567,05\u00a0UAH')
    expect(formatAmount(5, 'USD')).toBe('0,05\u00a0USD')
    expect(formatAmount(500, 'JPY')).toBe('500\u00a0JPY')
  })
})

describe('convertAmount', () => {
  it('считает кросс-курс и округляет половину от нуля', () => {
    expect(convertAmount(10000, 'USD', 'UAH', 1, 45.342)).toBe(453420)
    expect(convertAmount(453420, 'UAH', 'USD', 45.342, 1)).toBe(10000)
    expect(convertAmount(1, 'USD', 'UAH', 1, 0.5)).toBe(1)
    expect(convertAmount(-1, 'USD', 'UAH', 1, 0.5)).toBe(-1)
  })
  it('учитывает разное число знаков и очень малые курсы', () => {
    expect(convertAmount(100, 'USD', 'JPY', 1, 150)).toBe(150)
    expect(convertAmount(10_000_000, 'USD', 'BTC', 1, 1e-7)).toBe(1_000_000)
  })
  it('не принимает нулевой курс', () => {
    expect(() => convertAmount(1, 'USD', 'UAH', 0, 1)).toThrow()
  })
})

describe('allocate', () => {
  it('не теряет копейки', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(allocate(-100, [1, 1, 1])).toEqual([-34, -33, -33])
    expect(allocate(1000, [700, 300])).toEqual([700, 300])
    expect(allocate(5, [0, 1])).toEqual([0, 5])
  })
})
