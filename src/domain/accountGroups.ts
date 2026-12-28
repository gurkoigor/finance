import type { Account, AccountGroup } from './types'

/** Порядок групп на экране счетов. */
export const ACCOUNT_GROUPS: AccountGroup[] = ['bank', 'cash', 'property', 'vehicle', 'other', 'loan', 'debt']

/** Вид счёта. У счетов, созданных до появления видов, наличные узнаём по названию, остальное — банк. */
export const groupOf = (account: Account): AccountGroup =>
  account.group ?? (/cash|налич|готівк/i.test(account.name) ? 'cash' : 'bank')

/** Деньги, которыми платят каждый день; имущество, кредиты и долги сюда не входят. */
export const isMoney = (account: Account) => ['bank', 'cash'].includes(groupOf(account))

/** С этих счетов ничего не покупают: квартира и машина не кошелёк. */
export const isThing = (account: Account) => ['property', 'vehicle'].includes(groupOf(account))

/** Остаток ниже нуля — обычное дело: кредитная карта, кредит или долг. */
export const mayGoNegative = (account: Account) => !!account.credit || ['loan', 'debt'].includes(groupOf(account))
