import { afterEach, expect, it } from 'vitest'
import { hideSums } from '../src/ui/shared/hiddenSums'
import { aboutMoney, exchangeRate, plainMoney, shortMoney } from '../src/ui/shared/shortMoney'

afterEach(() => hideSums(false))

it('скрытые суммы не выдают ни цифр, ни длины числа, но знак и валюта видны', () => {
  const rates = { base: 'USD', date: '2026-12-01', rates: { USD: 1, PLN: 4 } } as never
  hideSums(true)
  expect(shortMoney(5, 'USD')).toBe('∗∗∗∗\u00a0$')
  expect(shortMoney(123_456_789, 'USD')).toBe('∗∗∗∗\u00a0$')
  expect(shortMoney(-123_456, 'PLN')).toBe('−∗∗∗∗\u00a0zł')
  expect(aboutMoney(40_000, 'PLN', 'USD', rates)).not.toMatch(/\d/)
  // В форме человек вводит сумму сам — её видно.
  expect(plainMoney(-123_456, 'PLN')).toBe('−1\u00a0234,56\u00a0zł')
  hideSums(false)
  expect(shortMoney(-123_456, 'PLN')).toBe('−1\u00a0234,56\u00a0zł')
})

it('курс обмена — от большей стороны, с учётом копеек валюты', () => {
  expect(exchangeRate(10_000, 'USD', 36_000, 'PLN')).toEqual(['1\u00a0$', '3,60\u00a0zł'])
  expect(exchangeRate(36_000, 'PLN', 10_000, 'USD')).toEqual(['1\u00a0$', '3,60\u00a0zł'])
  expect(exchangeRate(100, 'USD', 150, 'JPY')).toEqual(['1\u00a0$', '150,00\u00a0JPY'])
  expect(exchangeRate(0, 'USD', 5, 'PLN')).toBeNull()
})
