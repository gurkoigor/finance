import { groupOf, isMoney } from './accountGroups'
import { inPeriod } from './period'
import { accountBalances, isEstimate, totalBalance, totalsByMonth } from './ledger'
import { convertWith } from './rates'
import type { Account, Currency, IsoDate, Leg, Month, Operation, RateTable } from './types'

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
    /** Новая оценка инвестиций и имущества, новая сумма долгов. */
    fixes: number
    /** Исправлено, сколько вложено в инвестиции. */
    corrections: number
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
  const byId = new Map(accounts.map((a) => [a.id, a]))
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
      let corrections = 0
      for (const o of byMonth.get(month) ?? []) {
        if (o.kind !== 'fix') continue
        const amount = inBase(o.legs[0].amount, o.legs[0].currency, month)
        const account = byId.get(o.legs[0].accountId)
        if (account && (isMoney(account) || groupOf(account) === 'invest') && !isEstimate(o, account)) corrections += amount
        else fixes += amount
      }
      const total = balance - previous
      change = { total, flow, opening, transfers, fixes, corrections, exchange: total - flow - opening - transfers - fixes - corrections }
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
  /** Период, см. inPeriod. */
  period: string
  /** Пустая строка — без категории. */
  categoryId: string
  /** Категории, которые считаются вместе с этой: «Прочее» в бюджете — всё, у чего нет плана. */
  also?: string[]
  /** Только эти счета; не задано — все. */
  accounts?: string[] | null
}

/** Операции, где есть эта категория, и сколько на неё пришлось: у разбитых считается только её часть. */
export function categoryOperations(operations: Operation[], { kind, period, categoryId, also = [], accounts }: CategorySlice) {
  const wanted = new Set([categoryId, ...also])
  let total = 0
  const own = operations.filter((o) => {
    if (!o.parts.length || o.kind !== kind || !inPeriod(o.date, period)) return false
    if (accounts && !accounts.includes(o.legs[0].accountId) && !accounts.includes(o.property ?? '')) return false
    const parts = o.parts.filter((p) => wanted.has(p.categoryId))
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
    if (o.kind === 'expense' && !o.feeOf && active.has(o.legs[0].accountId) && (!last || o.createdAt > last.createdAt)) last = o
  return last?.legs[0].accountId
}

/** Откуда и куда был последний перевод, если этими счетами и валютами ещё пользуются. */
export function lastRoute(operations: Operation[], accounts: Account[]): Leg[] | undefined {
  const usable = (leg: Leg) => accounts.some((a) => a.id === leg.accountId && !a.archived && a.currencies.includes(leg.currency))
  let last: Operation | undefined
  for (const o of operations)
    if (o.kind === 'transfer' && o.legs.every(usable) && (!last || o.createdAt > last.createdAt)) last = o
  return last?.legs
}

/**
 * Операции с будущей датой ждут её отдельно: до этого дня их нет ни в остатках, ни в отчётах.
 * Ближайшие — первыми.
 */
export function splitPlanned(all: Operation[], today: IsoDate) {
  const planned = all.filter((o) => o.date > today).sort((a, b) => a.date.localeCompare(b.date) || b.createdAt - a.createdAt)
  return { operations: planned.length ? all.filter((o) => o.date <= today) : all, planned }
}

export interface OperationFilter {
  kind: Operation['kind'] | 'all'
  /** null — все; у имущества — вместе с тем, что к нему относится. */
  accounts: string[] | null
  month: Month | ''
}

export const filterOperations = (operations: Operation[], { kind, accounts, month }: OperationFilter) =>
  operations.filter((o) => (kind === 'all' || o.kind === kind)
    && (!accounts || accounts.includes(o.property ?? '') || o.legs.some((l) => accounts.includes(l.accountId)))
    && (!month || o.date.startsWith(month)))

/** Итоги отобранных операций; переводы не считаются. */
export function flowTotals(operations: Operation[]) {
  const totals = { income: 0, expense: 0 }
  for (const op of operations)
    if (op.kind === 'income' || op.kind === 'expense') for (const part of op.parts) totals[op.kind] += part.baseAmount
  return totals
}

/** Ровные отметки шкалы между bottom и top: 0, 30 000, 60 000… */
export function scaleMarks(bottom: number, top: number, count = 3): number[] {
  const rough = (top - bottom) / count
  if (!(rough > 0)) return [0]
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 3, 5, 10].map((n) => n * power).find((s) => s >= rough)!
  const marks: number[] = []
  for (let n = Math.ceil(bottom / step); n * step <= top; n++) marks.push(n * step)
  return marks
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
