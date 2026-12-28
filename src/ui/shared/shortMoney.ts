import { decimalsOf, formatAmount } from '../../domain/money'
import { convertWith } from '../../domain/rates'
import type { RateTable } from '../../domain/types'
import { sumsHidden } from './hiddenSums'

const SIGNS: Record<string, string> = { USD: '$', EUR: '€', UAH: '₴', GBP: '£', PLN: 'zł' }

/** Сумма для чтения: без пустых копеек и со знаком валюты вместо кода; «∗∗∗∗ $», если суммы скрыты.
 * Звёздочка — математическая: она стоит посередине строки, обычная висит вверху. */
export const shortMoney = (amount: number, currency: string) =>
  (sumsHidden() ? `${amount < 0 ? '−' : ''}∗∗∗∗\u00a0${currency}` : formatAmount(amount, currency).replace(/,00(?=\u00a0)/, ''))
    .replace(currency, SIGNS[currency] ?? currency)

/** Примерно в основной валюте, без копеек: «≈ 1 200 $». Пусто, если валюта та же или нет курса. */
export function aboutMoney(amount: number | null, currency: string, base: string, rates?: RateTable): string {
  const value = amount === null || currency === base ? null : convertWith(rates, amount, currency, base)
  if (value === null) return ''
  const unit = 10 ** decimalsOf(base)
  return `≈\u00a0${shortMoney(Math.round(value / unit) * unit || 0, base)}`
}
