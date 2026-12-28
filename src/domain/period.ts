import type { Month, Operation } from './types'

/** Чем меряют период в разбивке. */
export type Scope = 'month' | 'quarter' | 'year'

/** Месяцев в одном шаге. */
export const STEP: Record<Scope, number> = { month: 1, quarter: 3, year: 12 }

/** Период, в который попадает месяц: «2026-12», «2026-Q4» или «2026». */
export function periodOf(month: Month, scope: Scope): string {
  if (scope === 'month') return month
  const year = month.slice(0, 4)
  return scope === 'year' ? year : `${year}-Q${Math.ceil(Number(month.slice(5, 7)) / 3)}`
}

/** period — начало даты («2026-12», «2026», пусто для всего времени), квартал «2026-Q4» или даты «2026-12-01..2026-12-15». */
export function inPeriod(date: string, period: string): boolean {
  if (period.includes('..')) {
    const [from, to] = period.split('..')
    return date >= from && date <= to
  }
  return period.includes('Q') ? periodOf(date.slice(0, 7), 'quarter') === period : date.startsWith(period)
}

export interface Selection {
  /** null — все. У имущества — вместе с операциями, которые к нему относятся. */
  accounts: string[] | null
  categories: string[] | null
}

/**
 * Операции выбранных счетов, а в них — только части выбранных категорий: по ним считаются суммы отчётов.
 * Для правки такие операции не годятся.
 */
export function selectOperations(operations: Operation[], { accounts, categories }: Selection): Operation[] {
  const own = accounts && new Set(accounts)
  const wanted = categories && new Set(categories)
  if (!own && !wanted) return operations
  return operations.flatMap((o) => {
    if (own && !o.legs.some((l) => own.has(l.accountId)) && !own.has(o.property ?? '')) return []
    if (!wanted) return [o]
    const parts = o.parts.filter((p) => wanted.has(p.categoryId))
    return parts.length ? [{ ...o, parts }] : []
  })
}
