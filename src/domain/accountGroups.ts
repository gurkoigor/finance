import type { Account, AccountGroup } from './types'

/** Порядок видов на экране счетов. */
export const ACCOUNT_GROUPS: AccountGroup[] = ['bank', 'cash', 'invest', 'loan', 'debt']

/** Вид счёта. Если он не задан или незнаком, наличные узнаём по названию, остальное — банк. */
export const groupOf = (account: Account): AccountGroup =>
  account.group && ACCOUNT_GROUPS.includes(account.group) ? account.group
    : /cash|налич|готівк/i.test(account.name) ? 'cash' : 'bank'

export const isDebt = (account: Account) => ['loan', 'debt'].includes(groupOf(account))

/** Деньги, которыми платят каждый день; инвестиции, кредиты и долги в общий баланс не входят. */
export const isMoney = (account: Account) => ['bank', 'cash'].includes(groupOf(account))

/** Остаток ниже нуля — обычное дело: кредитная карта, кредит или долг. */
export const mayGoNegative = (account: Account) => !!account.credit || isDebt(account)
