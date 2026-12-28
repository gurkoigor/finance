import { expect, it } from 'vitest'
import { aboutMoney } from '../src/ui/shared/shortMoney'

it('примерная сумма — без копеек, для той же валюты и без курса пусто', () => {
  const rates = { date: '2026-12-28', base: 'USD', source: 'frankfurter' as const, rates: { PLN: 4, JPY: 150 } }
  expect(aboutMoney(1_000_150, 'PLN', 'USD', rates)).toBe('≈\u00a02\u00a0500\u00a0$')
  expect(aboutMoney(10_000, 'USD', 'JPY', rates)).toBe('≈\u00a015\u00a0000\u00a0JPY')
  expect(aboutMoney(0, 'PLN', 'USD', rates)).toBe('≈\u00a00\u00a0$')
  expect([aboutMoney(5, 'USD', 'USD', rates), aboutMoney(5, 'EUR', 'USD', rates), aboutMoney(null, 'PLN', 'USD', rates)]).toEqual(['', '', ''])
})
