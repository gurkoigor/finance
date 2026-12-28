import { formatAmount } from '../../domain/money'

const SIGNS: Record<string, string> = { USD: '$', EUR: '€', UAH: '₴', GBP: '£', PLN: 'zł' }

/** Сумма для чтения: без пустых копеек и со знаком валюты вместо кода. */
export const shortMoney = (amount: number, currency: string) =>
  formatAmount(amount, currency).replace(/,00(?=\u00a0)/, '').replace(currency, SIGNS[currency] ?? currency)
