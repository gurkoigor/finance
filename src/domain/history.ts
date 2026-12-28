import { accountBalances, totalBalance, totalsByMonth } from './ledger'
import { convertWith } from './rates'
import type { Category, CategoryPlan, Account, Currency, Month, Operation, RateTable } from './types'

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
    /** Новая сумма инвестиций и долгов. */
    fixes: number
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

  // Месяцы идут по порядку, поэтому остатки копятся: каждая операция учитывается один раз.
  const byMonth = new Map<Month, Operation[]>()
  for (const o of own) {
    const list = byMonth.get(o.date.slice(0, 7))
    if (list) list.push(o)
    else byMonth.set(o.date.slice(0, 7), [o])
  }
  const queue = [...byMonth.keys()].sort()
  const running = accountBalances(accounts, [])
  const balanceAt = (month: Month) => {
    while (queue.length && queue[0] <= month)
      for (const op of byMonth.get(queue.shift()!)!)
        for (const leg of op.legs) {
          const byCurrency = running.get(leg.accountId)
          byCurrency?.set(leg.currency, (byCurrency.get(leg.currency) ?? 0) + leg.amount)
        }
    if (month < began) return { balance: null, noRate: false }
    const opened = new Map([...running].filter(([id]) => start.get(id)! <= month))
    const { total, missing } = totalBalance(opened, base, ratesFor(month))
    return missing.length ? { balance: null, noRate: true } : { balance: total, noRate: false }
  }

  const inBase = (amount: number, currency: Currency, month: Month) =>
    convertWith(ratesFor(month), amount, currency, base) ?? 0

  const flows = totalsByMonth(own)
  let previous = balanceAt(lastMonths(months[0], 2)[0]).balance
  return months.map((month) => {
    const { balance, noRate } = balanceAt(month)
    let change: BalanceMonth['change'] = null
    if (balance !== null && previous !== null) {
      const totals = flows.get(month)
      const flow = totals ? totals.income - totals.expense : 0
      let opening = 0
      for (const a of accounts)
        if (start.get(a.id) === month)
          for (const c of a.currencies) opening += inBase(a.opening[c] ?? 0, c, month)
      let transfers = 0
      if (partial)
        for (const o of byMonth.get(month) ?? [])
          if (o.kind === 'transfer')
            for (const l of o.legs) if (ids.has(l.accountId)) transfers += inBase(l.amount, l.currency, month)
      let fixes = 0
      for (const o of byMonth.get(month) ?? [])
        if (o.kind === 'fix') fixes += inBase(o.legs[0].amount, o.legs[0].currency, month)
      const total = balance - previous
      change = { total, flow, opening, transfers, fixes, exchange: total - flow - opening - transfers - fixes }
    }
    previous = balance
    return { balance, noRate, change }
  })
}

/** Доходы и расходы по месяцам; null — в этом месяце их не было. */
export function flowHistory(operations: Operation[], months: Month[]) {
  const totals = totalsByMonth(operations)
  return {
    income: months.map((m) => totals.get(m)?.income || null),
    expense: months.map((m) => totals.get(m)?.expense || null),
  }
}

export interface CategorySlice {
  kind: 'expense' | 'income'
  /** Начало даты: месяц «2026-12», год «2026» или пусто для всего времени. */
  period: string
  /** Пустая строка — без категории. */
  categoryId: string
}

/** Операции, где есть эта категория, и сколько на неё пришлось: у разбитых считается только её часть. */
export function categoryOperations(operations: Operation[], { kind, period, categoryId }: CategorySlice) {
  let total = 0
  const own = operations.filter((o) => {
    if (!o.parts.length || o.kind !== kind || !o.date.startsWith(period)) return false
    const parts = o.parts.filter((p) => p.categoryId === categoryId)
    total += parts.reduce((sum, p) => sum + p.baseAmount, 0)
    return parts.length > 0
  })
  return { operations: own, total }
}

/** Счёт последней записанной траты: с него, скорее всего, будет и следующая. */
export function lastUsedAccount(operations: Operation[], accounts: Account[]): string | undefined {
  const active = new Set(accounts.filter((a) => !a.archived).map((a) => a.id))
  let last: Operation | undefined
  for (const o of operations)
    if (o.kind === 'expense' && active.has(o.legs[0].accountId) && (!last || o.createdAt > last.createdAt)) last = o
  return last?.legs[0].accountId
}

/**
 * Категории для быстрого выбора: сначала с планом в последнем заполненном месяце (крупные вперёд), потом те,
 * что чаще встречаются в последних операциях. Если истории мало, добавляются остальные по порядку.
 */
export function frequentCategories(
  operations: Operation[], categories: Category[], kind: Category['kind'], plans: CategoryPlan[] = [], limit = 4,
): Category[] {
  const own = new Set(categories.filter((c) => c.kind === kind).map((c) => c.id))
  const filled = plans.filter((p) => p.amount > 0 && own.has(p.categoryId))
  const month = filled.reduce((last, p) => (p.month > last ? p.month : last), '')
  const planned = new Map(filled.filter((p) => p.month === month).map((p) => [p.categoryId, p.amount]))
  const recent = operations
    .filter((o) => o.kind === kind && o.parts.some((p) => p.categoryId))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, 150)
  const count = new Map<string, number>()
  for (const o of recent)
    for (const id of new Set(o.parts.map((p) => p.categoryId))) count.set(id, (count.get(id) ?? 0) + 1)
  return categories
    .filter((c) => own.has(c.id))
    .sort((a, b) => (planned.get(b.id) ?? 0) - (planned.get(a.id) ?? 0)
      || (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0) || a.order - b.order)
    .slice(0, limit)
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
    if (op.kind === 'income' || op.kind === 'expense') for (const part of op.parts) totals[op.kind] += part.baseAmount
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
