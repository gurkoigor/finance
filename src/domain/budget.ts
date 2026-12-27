import { monthTotals } from './ledger'
import type { Category, CategoryPlan, Month, MonthPlan, Operation } from './types'

/** Расходы месяца по категориям в основной валюте; пустой ключ — без категории. */
export function monthSpending(month: Month, operations: Operation[]): Map<string, number> {
  const result = new Map<string, number>()
  for (const op of operations) {
    if (op.kind !== 'expense' || op.date.slice(0, 7) !== month) continue
    for (const part of op.parts) result.set(part.categoryId, (result.get(part.categoryId) ?? 0) + part.baseAmount)
  }
  return result
}

/** Доходы месяца по категориям в основной валюте; пустой ключ — без категории. */
export function monthIncome(month: Month, operations: Operation[]): Map<string, number> {
  const result = new Map<string, number>()
  for (const op of operations) {
    if (op.kind !== 'income' || op.date.slice(0, 7) !== month) continue
    for (const part of op.parts) result.set(part.categoryId, (result.get(part.categoryId) ?? 0) + part.baseAmount)
  }
  return result
}

export interface CategoryRow {
  categoryId: string
  spent: number
  planned: number
}

/**
 * Строки бюджета месяца: все категории расходов по порядку, плюс «без категории», если на неё
 * что-то потрачено. Остатки прошлых месяцев не переносятся.
 */
export function categoryRows(
  month: Month, operations: Operation[], categories: Category[], plans: CategoryPlan[],
): CategoryRow[] {
  const spending = monthSpending(month, operations)
  const planned = new Map(plans.filter((p) => p.month === month).map((p) => [p.categoryId, p.amount]))
  const ids = categories.filter((c) => c.kind === 'expense').map((c) => c.id)
  if (spending.get('')) ids.push('')
  return ids.map((categoryId) => ({
    categoryId, spent: spending.get(categoryId) ?? 0, planned: planned.get(categoryId) ?? 0,
  }))
}

export const overspent = (row: CategoryRow): number => Math.max(0, row.spent - row.planned)

/** Для главной: только категории с планом или тратами; сначала перерасход, потом по величине трат. */
export const activeRows = (rows: CategoryRow[]): CategoryRow[] =>
  rows
    .filter((r) => r.spent || r.planned)
    .sort((a, b) => overspent(b) - overspent(a) || b.spent - a.spent || b.planned - a.planned)

/** Планы категорий доходов или расходов за месяц, в сумме. */
export const plannedSum = (month: Month, categories: Category[], plans: CategoryPlan[], kind: Category['kind']) => {
  const ids = new Set(categories.filter((c) => c.kind === kind).map((c) => c.id))
  return plans.reduce((sum, p) => sum + (p.month === month && ids.has(p.categoryId) ? p.amount : 0), 0)
}

/**
 * Итоги месяца. «Все доходы» и «все расходы», пока не заданы, равны суммам по категориям.
 * Траты без плана идут из нераспределённой части расходов.
 */
export function monthForecast(input: {
  month: Month
  currentMonth: Month
  plan?: MonthPlan
  incomePlanned: number
  rows: CategoryRow[]
  operations: Operation[]
}) {
  const { month, currentMonth, plan, incomePlanned, rows, operations } = input
  const actual = monthTotals(month, operations)
  const past = month < currentMonth
  const planned = rows.reduce((sum, r) => sum + r.planned, 0)
  const totalIncome = plan?.expectedIncome || incomePlanned
  const limit = plan?.expenseLimit || planned
  const unplanned = rows.reduce((sum, r) => sum + (r.planned ? 0 : r.spent), 0)
  return {
    totalIncome,
    limit,
    planned,
    /** Сколько бюджета расходов ещё не расписано по категориям. */
    unallocated: limit - planned,
    /** «Всё остальное»: траты категорий без плана против нераспределённой суммы. */
    rest: { planned: Math.max(0, limit - planned), spent: unplanned },
    actualIncome: actual.income,
    actualExpense: actual.expense,
    past,
  }
}

/** Накопления по прошедшим месяцам, где были доходы или расходы; новые сверху. */
export function savingsHistory(currentMonth: Month, operations: Operation[]) {
  const months = new Set(
    operations.filter((o) => o.kind !== 'transfer').map((o) => o.date.slice(0, 7)).filter((m) => m < currentMonth),
  )
  return [...months].sort().reverse().map((month) => {
    const { income, expense } = monthTotals(month, operations)
    return { month, savings: income - expense }
  })
}
