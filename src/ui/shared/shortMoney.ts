import { decimalsOf, formatAmount } from '../../domain/money'
import { convertWith } from '../../domain/rates'
import type { RateTable } from '../../domain/types'
import { sumsHidden } from './hiddenSums'

const SIGNS: Record<string, string> = { USD: '$', EUR: '€', UAH: '₴', GBP: '£', PLN: 'zł' }

export const signOf = (currency: string) => SIGNS[currency] ?? currency

/** То же, что shortMoney, но видно всегда: для сумм, которые человек сам вводит в форме. */
export const plainMoney = (amount: number, currency: string) =>
  formatAmount(amount, currency).replace(/,00(?=\u00a0)/, '').replace(currency, signOf(currency))

/** Курс обмена от большей стороны, чтобы не читать «0,24»: [за 1 чего, сколько]. */
export function exchangeRate(sent: number, from: string, got: number, to: string): [string, string] | null {
  if (!(sent > 0) || !(got > 0)) return null
  const rate = got / 10 ** decimalsOf(to) / (sent / 10 ** decimalsOf(from))
  const [one, value, other] = rate >= 1 ? [from, rate, to] : [to, 1 / rate, from]
  return [`1\u00a0${signOf(one)}`, `${value.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: value < 100 ? 4 : 2 })}\u00a0${signOf(other)}`]
}

/** Сумма для чтения: без пустых копеек и со знаком валюты вместо кода; «∗∗∗∗ $», если суммы скрыты.
 * Звёздочка — математическая: она стоит посередине строки, обычная висит вверху. */
export const shortMoney = (amount: number, currency: string) =>
  sumsHidden() ? `${amount < 0 ? '−' : ''}∗∗∗∗\u00a0${signOf(currency)}` : plainMoney(amount, currency)

/** Без копеек: для крупных сумм, которые смотрят, а не сверяют. У криптовалют дробная часть важна, её не трогаем. */
export function wholeMoney(amount: number, currency: string): string {
  const unit = decimalsOf(currency) === 2 ? 100 : 1
  return shortMoney(Math.round(amount / unit) * unit || 0, currency)
}

/** Примерно в основной валюте, без копеек: «≈ 1 200 $». Пусто, если валюта та же или нет курса. */
export function aboutMoney(amount: number | null, currency: string, base: string, rates?: RateTable): string {
  const value = amount === null || currency === base ? null : convertWith(rates, amount, currency, base)
  if (value === null) return ''
  const unit = 10 ** decimalsOf(base)
  return `≈\u00a0${shortMoney(Math.round(value / unit) * unit || 0, base)}`
}
