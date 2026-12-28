import type { Account, AccountGroup } from './types'

/** Порядок видов на экране счетов. */
export const ACCOUNT_GROUPS: AccountGroup[] = ['bank', 'cash', 'invest', 'property', 'loan', 'debt']

/** Вид счёта. Если он не задан или незнаком, наличные узнаём по названию, остальное — банк. */
export const groupOf = (account: Account): AccountGroup =>
  account.group && ACCOUNT_GROUPS.includes(account.group) ? account.group
    : /cash|налич|готівк/i.test(account.name) ? 'cash' : 'bank'

export const isDebt = (account: Account) => ['loan', 'debt'].includes(groupOf(account))

/** Деньги, которыми платят каждый день, в отличие от инвестиций, имущества, кредитов и долгов. */
export const isMoney = (account: Account) => ['bank', 'cash'].includes(groupOf(account))

/** Общий баланс — банки и наличные, если для счёта не выбрано иначе. */
export const inBalance = (account: Account) => account.inBalance ?? isMoney(account)

/** Остаток ниже нуля — обычное дело: кредитная карта, кредит или долг. */
export const mayGoNegative = (account: Account) => !!account.credit || isDebt(account)
