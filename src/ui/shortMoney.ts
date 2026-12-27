import { formatAmount } from '../domain/money'

/** Суммы в бюджете короткие: без пустых копеек, доллар значком. */
export const shortMoney = (amount: number, currency: string) =>
  formatAmount(amount, currency).replace(',00', '').replace('USD', '$')
