import { totalBalance, type Balances } from './ledger'
import { convertWith } from './rates'
import type { Currency, Goal, GoalMark, Leg, Month, Operation, RateTable } from './types'

export interface GoalProgress {
  /** null — нет курса, чтобы перевести остаток счёта в валюту цели. */
  saved: number | null
  left: number
  share: number
  done: boolean
  /** Сколько откладывать в месяц, считая текущий; null без срока или когда цель достигнута. */
  perMonth: number | null
  overdue: boolean
  /** На счёте меньше, чем отложено на его цели: деньги взяли, не отметив, или портфель упал. */
  short: boolean
}

const monthIndex = (month: Month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7))

/** Очередь: раньше срок — раньше цель, без срока — в конце, при равных — кто раньше создан. */
export const byDeadline = (a: Goal, b: Goal) =>
  (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.order - b.order

/** Цели, на которые идёт весь этот счёт, по очереди. Цели с частью счёта в очереди не стоят. */
export const queueOf = (goal: Goal, goals: Goal[]): Goal[] =>
  goal.accountId && !goal.part ? goals.filter((g) => g.accountId === goal.accountId && !g.part).sort(byDeadline) : [goal]

/** Отложено на цель пометками в операциях её счёта, в валюте цели; null — нет курса. */
export function markedFor(goal: Goal, operations: Operation[], rates: RateTable | undefined): number | null {
  const sums = new Map<Currency, number>()
  for (const op of operations)
    for (const m of op.goals ?? [])
      if (m.goalId === goal.id && m.accountId === goal.accountId) sums.set(m.currency, (sums.get(m.currency) ?? 0) + m.amount)
  let total = 0
  for (const [currency, amount] of sums) {
    const converted = convertWith(rates, amount, currency, goal.currency)
    if (converted === null) return null
    total += converted
  }
  return total
}

/** Сколько принадлежит цели, которая занимает часть счёта. */
export function partSaved(goal: Goal, operations: Operation[], rates: RateTable | undefined): number | null {
  const marked = markedFor(goal, operations, rates)
  return marked === null ? null : goal.saved + marked
}

/**
 * Со счёта уходит больше, чем на нём свободно: сколько придётся снять с целей сверх указанного.
 * Сначала с тех, что нужны позже. Все суммы — в валюте списания.
 */
export function shortfall(amount: number, total: number, list: { goal: Goal; has: number; mark: number }[]) {
  const free = Math.max(0, total - list.reduce((sum, g) => sum + g.has, 0))
  let need = amount - free - list.reduce((sum, g) => sum + g.mark, 0)
  const taken = [...list].sort((a, b) => byDeadline(b.goal, a.goal)).flatMap(({ goal, has, mark }) => {
    const extra = Math.min(has - mark, need)
    if (extra <= 0) return []
    need -= extra
    return [{ goal, extra, left: has - mark - extra }]
  })
  return { free, taken }
}

/** Пометка для движения по счёту цели: знак — как у движения. */
export function goalMark(goal: Goal, leg: Leg, amount: number): GoalMark {
  if (amount < 0) throw new Error(`Проверьте сумму для цели «${goal.name}»`)
  if (amount > Math.abs(leg.amount)) throw new Error(`Для цели «${goal.name}» указано больше, чем сумма операции`)
  return { goalId: goal.id, accountId: leg.accountId, currency: leg.currency, amount: leg.amount < 0 ? -amount : amount }
}

/**
 * Прогресс цели. Части счёта считаются первыми. Остальное заполняет цели, которым отдан весь счёт, по очереди:
 * следующей достаётся то, что осталось после предыдущих.
 */
export function goalProgress(
  goal: Goal, balances: Balances, rates: RateTable | undefined, current: Month,
  goals: Goal[] = [goal], operations: Operation[] = [],
): GoalProgress {
  let saved: number | null = goal.saved
  let short = false
  const account = goal.accountId ? balances.get(goal.accountId) : undefined
  if (account) {
    const { total, missing } = totalBalance(new Map([[goal.accountId!, account]]), goal.currency as Currency, rates)
    let free: number | null = missing.length ? null : total
    const take = (amount: number | null, currency: Currency) => {
      const taken = amount === null ? null : convertWith(rates, amount, currency, goal.currency)
      free = free === null || taken === null ? null : free - taken
    }
    const parts = goals.filter((g) => g.part && g.accountId === goal.accountId)
    for (const g of parts) take(partSaved(g, operations, rates), g.currency)
    if (goal.part) {
      saved = partSaved(goal, operations, rates)
      short = free !== null && free < 0 && !!saved
    } else {
      if (free !== null && parts.length) free = Math.max(0, free)
      const queue = queueOf(goal, goals)
      const place = queue.findIndex((g) => g.id === goal.id)
      for (const before of queue.slice(0, Math.max(0, place))) {
        take(before.target, before.currency)
        if (free !== null) free = Math.max(0, free)
      }
      // Лишнее уходит следующей цели, а у последней остаётся видно.
      saved = free !== null && place >= 0 && place < queue.length - 1 ? Math.min(free, goal.target) : free
    }
  }
  const left = Math.max(0, goal.target - (saved ?? 0))
  const done = saved !== null && left === 0
  const months = goal.deadline ? monthIndex(goal.deadline) - monthIndex(current) + 1 : null
  return {
    saved,
    left,
    share: Math.max(0, Math.min(1, (saved ?? 0) / goal.target)),
    done,
    // Вверх, чтобы к сроку хватило.
    perMonth: months !== null && months > 0 && !done && saved !== null ? Math.ceil(left / months) : null,
    overdue: months !== null && months <= 0 && !done,
    short,
  }
}
