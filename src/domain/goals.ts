import { totalBalance, type Balances } from './ledger'
import type { Currency, Goal, Month, RateTable } from './types'

export interface GoalProgress {
  /** null — нет курса, чтобы перевести остаток счёта в валюту цели. */
  saved: number | null
  left: number
  share: number
  done: boolean
  /** Сколько откладывать в месяц, считая текущий; null без срока или когда цель достигнута. */
  perMonth: number | null
  overdue: boolean
}

const monthIndex = (month: Month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7))

export function goalProgress(goal: Goal, balances: Balances, rates: RateTable | undefined, current: Month): GoalProgress {
  let saved: number | null = goal.saved
  const account = goal.accountId ? balances.get(goal.accountId) : undefined
  if (account) {
    const { total, missing } = totalBalance(new Map([[goal.accountId!, account]]), goal.currency as Currency, rates)
    saved = missing.length ? null : total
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
  }
}
