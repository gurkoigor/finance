import { afterEach, expect, it } from 'vitest'
import { hideSums } from '../src/ui/shared/hiddenSums'
import { aboutMoney, shortMoney } from '../src/ui/shared/shortMoney'

afterEach(() => hideSums(false))

it('скрытые суммы не выдают ни цифр, ни длины числа, но знак и валюта видны', () => {
  const rates = { base: 'USD', date: '2026-12-01', rates: { USD: 1, PLN: 4 } } as never
  hideSums(true)
  expect(shortMoney(5, 'USD')).toBe('∗∗∗∗\u00a0$')
  expect(shortMoney(123_456_789, 'USD')).toBe('∗∗∗∗\u00a0$')
  expect(shortMoney(-123_456, 'PLN')).toBe('−∗∗∗∗\u00a0zł')
  expect(aboutMoney(40_000, 'PLN', 'USD', rates)).not.toMatch(/\d/)
  hideSums(false)
  expect(shortMoney(-123_456, 'PLN')).toBe('−1\u00a0234,56\u00a0zł')
})
