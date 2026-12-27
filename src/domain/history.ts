import { accountBalances, monthTotals, totalBalance } from './ledger'
import { convertWith } from './rates'
import type { Account, Currency, Month, Operation, RateTable } from './types'

/** count месяцев подряд, последний — last. */
export function lastMonths(last: Month, count: number): Month[] {
  const [year, month] = last.split('-').map(Number)
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(year, month - count + i, 1)).toISOString().slice(0, 7))
}

/** Последний день месяца: на эту дату берётся курс для остатков. */
export function monthEnd(month: Month): string {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10)
}

export interface BalanceMonth {
  /** null — истории ещё нет или нет курса на конец месяца. */
  balance: number | null
  noRate: boolean
  /** Разбор изменения к прошлому месяцу; null, если сравнивать не с чем. */
  change: null | {
    total: number
    /** Доходы минус расходы по курсу на дату каждой операции. */
    flow: number
    /** Начальные остатки счетов, добавленных в этом месяце. */
    opening: number
    /** Переводы на другие счета и с них — только когда выбраны не все счета. */
    transfers: number
    /** Всё остальное: переоценка валют по курсу конца месяца и разница курсов при обмене. */
    exchange: number
  }
}

/**
 * Баланс на конец каждого месяца: остатки в валютах счетов по курсу на конец этого месяца.
 * Текущий месяц — по сегодняшнему курсу (его даёт ratesFor).
 */
export function balanceHistory(input: {
  accounts: Account[]
  /** Все счета, включая архивные: от этого зависит, считать ли переводы. */
  allAccounts: Account[]
  operations: Operation[]
  base: Currency
  months: Month[]
  ratesFor: (month: Month) => RateTable | undefined
}): BalanceMonth[] {
  const { accounts, allAccounts, operations, base, months, ratesFor } = input
  const current = months.at(-1)!
  const ids = new Set(accounts.map((a) => a.id))
  const partial = accounts.length < allAccounts.length
  const own = operations.filter((o) => o.legs.some((l) => ids.has(l.accountId)))
  const earliest = (list: Operation[], fallback: Month) =>
    list.reduce((min, o) => (o.date.slice(0, 7) < min ? o.date.slice(0, 7) : min), fallback)
  const first = earliest(operations, current)

  // С какого месяца счёт участвует. У счетов из старых версий даты открытия нет — с начала истории.
  const start = new Map(accounts.map((a) => [a.id, a.openingDate
    ? earliest(own.filter((o) => o.legs.some((l) => l.accountId === a.id)), a.openingDate.slice(0, 7))
    : first]))
  const began = [...start.values()].reduce((min, m) => (m < min ? m : min), current)

  const balanceAt = (month: Month) => {
    if (month < began) return { balance: null, noRate: false }
    const { total, missing } = totalBalance(
      accountBalances(accounts.filter((a) => start.get(a.id)! <= month), own.filter((o) => o.date.slice(0, 7) <= month)),
      base, ratesFor(month))
    return missing.length ? { balance: null, noRate: true } : { balance: total, noRate: false }
  }

  const inBase = (amount: number, currency: Currency, month: Month) =>
    convertWith(ratesFor(month), amount, currency, base) ?? 0

  let previous = balanceAt(lastMonths(months[0], 2)[0]).balance
  return months.map((month) => {
    const { balance, noRate } = balanceAt(month)
    let change: BalanceMonth['change'] = null
    if (balance !== null && previous !== null) {
      const totals = monthTotals(month, own)
      const flow = totals.income - totals.expense
      let opening = 0
      for (const a of accounts)
        if (start.get(a.id) === month)
          for (const c of a.currencies) opening += inBase(a.opening[c] ?? 0, c, month)
      let transfers = 0
      if (partial)
        for (const o of own)
          if (o.kind === 'transfer' && o.date.startsWith(month))
            for (const l of o.legs) if (ids.has(l.accountId)) transfers += inBase(l.amount, l.currency, month)
      const total = balance - previous
      change = { total, flow, opening, transfers, exchange: total - flow - opening - transfers }
    }
    previous = balance
    return { balance, noRate, change }
  })
}

/** Доходы и расходы по месяцам; null — в этом месяце их не было. */
export function flowHistory(operations: Operation[], months: Month[]) {
  const totals = months.map((m) => monthTotals(m, operations))
  return {
    income: totals.map((t) => t.income || null),
    expense: totals.map((t) => t.expense || null),
  }
}

export interface OperationFilter {
  kind: Operation['kind'] | 'all'
  /** Пустая строка — все. */
  accountId: string
  month: Month | ''
}

export const filterOperations = (operations: Operation[], { kind, accountId, month }: OperationFilter) =>
  operations.filter((o) => (kind === 'all' || o.kind === kind)
    && (!accountId || o.legs.some((l) => l.accountId === accountId))
    && (!month || o.date.startsWith(month)))

/** Итоги отобранных операций; переводы не считаются. */
export function flowTotals(operations: Operation[]) {
  const totals = { income: 0, expense: 0 }
  for (const op of operations)
    if (op.kind !== 'transfer') for (const part of op.parts) totals[op.kind] += part.baseAmount
  return totals
}

export const PERIODS = { '3': '3 мес', '6': '6 мес', '12': '12 мес', year: 'Этот год', all: 'Всё' } as const
export type Period = keyof typeof PERIODS

/** Месяцы периода по порядку, последний — нынешний. «Всё» — с первой операции. */
export function periodMonths(period: Period, current: Month, operations: Operation[]): Month[] {
  if (period === 'year') return lastMonths(current, Number(current.slice(5)))
  if (period !== 'all') return lastMonths(current, Number(period))
  const first = operations.reduce((min, o) => (o.date.slice(0, 7) < min ? o.date.slice(0, 7) : min), current)
  const span = (Number(current.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + Number(current.slice(5)) - Number(first.slice(5))
  return lastMonths(current, span + 1)
}
