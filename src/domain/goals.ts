import { totalBalance, type Balances } from './ledger'
import { convertWith } from './rates'
import type { Currency, Goal, GoalMark, GoalSource, Leg, Month, Operation, RateTable } from './types'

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
  /** Сколько в цели с каждого её счёта, в валюте цели. */
  shares: GoalShare[]
}

export interface GoalShare {
  accountId: string
  part: boolean
  amount: number | null
  /** На этом счёте меньше, чем отложено на его цели. */
  short: boolean
}

/** Из potentialBalances: во сколько раз выросли счета и сколько на них вложено. */
interface Potential { growth: Map<string, number>; paid: Balances }

const monthIndex = (month: Month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7))

/** Очередь: раньше срок — раньше цель, без срока — в конце, при равных — кто раньше создан. */
export const byDeadline = (a: Goal, b: Goal) =>
  (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.order - b.order

/** Все счета цели; пусто — сумму вносят вручную. */
export const sourcesOf = (goal: Goal): GoalSource[] => goal.accountId
  ? [{ accountId: goal.accountId, ...(goal.part ? { part: true } : {}), saved: goal.saved }, ...(goal.more ?? [])] : []

/** Та же цель с другим набором счетов; без счетов остаётся сумма, внесённая вручную. */
export function withSources({ accountId: _, part: __, more: ___, ...goal }: Goal, [first, ...more]: GoalSource[]): Goal {
  return first ? { ...goal, ...first, ...(more.length ? { more } : {}) } : { ...goal, saved: Math.max(0, goal.saved) }
}

/** Та же цель, но этот счёт идёт на неё целиком, а не частью. */
export const withAll = (goal: Goal, accountId: string): Goal =>
  withSources(goal, sourcesOf(goal).map((s) => (s.accountId === accountId ? { accountId, saved: 0 } : s)))

/** Убирает у цели счета, которых больше нет. */
export const keepSources = (goal: Goal, exists: (accountId: string) => boolean): Goal =>
  sourcesOf(goal).every((s) => exists(s.accountId)) ? goal : withSources(goal, sourcesOf(goal).filter((s) => exists(s.accountId)))

const has = (goal: Goal, accountId: string | undefined, part: boolean) =>
  sourcesOf(goal).some((s) => s.accountId === accountId && !!s.part === part)

/** Цели принадлежит часть этого счёта. */
export const hasPartOf = (goal: Goal, accountId: string) => has(goal, accountId, true)

/** Цели, на которые идёт весь этот счёт, по очереди. Цели с частью счёта в очереди не стоят. */
export const queueOf = (goal: Goal, goals: Goal[], accountId = goal.accountId): Goal[] =>
  has(goal, accountId, false) ? goals.filter((g) => has(g, accountId, false)).sort(byDeadline) : [goal]

/** Отложено на цель пометками в операциях счёта, в валюте цели; null — нет курса. */
export function markedFor(
  goal: Goal, operations: Operation[], rates: RateTable | undefined, accountId = goal.accountId,
): number | null {
  const sums = new Map<Currency, number>()
  for (const op of operations)
    for (const m of op.goals ?? [])
      if (m.goalId === goal.id && m.accountId === accountId) sums.set(m.currency, (sums.get(m.currency) ?? 0) + m.amount)
  let total = 0
  for (const [currency, amount] of sums) {
    const converted = convertWith(rates, amount, currency, goal.currency)
    if (converted === null) return null
    total += converted
  }
  return total
}

/** Сколько принадлежит цели на счёте, который она занимает частично. */
export function partSaved(
  goal: Goal, operations: Operation[], rates: RateTable | undefined, accountId = goal.accountId,
): number | null {
  const marked = markedFor(goal, operations, rates, accountId)
  return marked === null ? null : (sourcesOf(goal).find((s) => s.accountId === accountId)?.saved ?? 0) + marked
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
 * Делит деньги счетов между целями. Сначала части счетов, затем цели, которым отдан весь счёт, по очереди:
 * следующей достаётся то, что осталось после предыдущих. Цель сначала берёт со счетов, которые ни с кем не делит.
 * potential — деление по текущей стоимости: меняются только доли с выросших счетов, остальные берутся из fixed.
 */
function shareOut(goals: Goal[], balances: Balances, rates: RateTable | undefined, operations: Operation[],
  potential?: Potential, fixed?: Map<string, GoalShare[]>) {
  const partOf = (g: Goal, accountId: string) => {
    const sum = partSaved(g, operations, rates, accountId)
    return sum === null ? null : Math.round(sum * (potential?.growth.get(accountId) ?? 1))
  }
  const keeps = (accountId: string) => !!fixed && !potential?.growth.has(accountId)
  const result = new Map(goals.map((g) => [g.id, sourcesOf(g).map((s, i): GoalShare => (keeps(s.accountId) ? { ...fixed!.get(g.id)![i] } : {
    accountId: s.accountId, part: !!s.part, short: false,
    amount: s.part ? partOf(g, s.accountId) : balances.has(s.accountId) ? 0 : s.saved,
  }))]))
  const all = goals.flatMap((goal) => result.get(goal.id)!.map((share) => ({ goal, share })))
  const taken = new Map<string, { amount: number | null; currency: Currency }[]>()
  for (const { goal, share } of all)
    if (share.part) taken.set(share.accountId, [...(taken.get(share.accountId) ?? []), { amount: share.amount, currency: goal.currency }])
  const withParts = new Set(taken.keys())

  /** Сколько на счёте осталось после тех, кто уже взял, в этой валюте; null — нет курса. */
  const freeIn = (accountId: string, currency: Currency) => {
    const { total, missing } = totalBalance(new Map([[accountId, balances.get(accountId)!]]), currency, rates)
    let free: number | null = missing.length ? null : total
    for (const t of taken.get(accountId) ?? []) {
      const part = t.amount === null ? null : convertWith(rates, t.amount, t.currency, currency)
      free = free === null || part === null ? null : free - part
    }
    return free
  }
  for (const { goal, share } of all)
    if (share.part && balances.has(share.accountId)) share.short = !!share.amount && (freeIn(share.accountId, goal.currency) ?? 0) < 0

  const started = new Set(withParts)
  const empty = new Set<string>()
  const later = (accountId: string, after: Goal) => {
    const queue = queueOf(after, goals, accountId)
    return queue.slice(queue.indexOf(after) + 1).length > 0
  }
  for (const goal of [...goals].sort(byDeadline)) {
    const own = result.get(goal.id)!
    const whole = own.filter((s) => !s.part && balances.has(s.accountId) && !keeps(s.accountId))
      .sort((a, b) => Number(later(a.accountId, goal)) - Number(later(b.accountId, goal)))
    for (const share of whole) {
      const { accountId } = share
      let free = empty.has(accountId) ? 0 : freeIn(accountId, goal.currency)
      if (free !== null && started.has(accountId)) free = Math.max(0, free)
      started.add(accountId)
      const before = own.reduce<number | null>((sum, s) => (sum === null || s.amount === null ? null : sum + s.amount), 0)
      const need = Math.max(0, goal.target - (before ?? 0))
      // Лишнее уходит следующей цели, а у последней остаётся видно.
      share.amount = free !== null && later(accountId, goal) ? Math.min(free, need) : free
      if (free !== null && share.amount === free) empty.add(accountId)
      taken.set(accountId, [...(taken.get(accountId) ?? []), { amount: share.amount, currency: goal.currency }])
    }
  }
  return result
}

/** Прогресс цели и сколько в ней с каждого счёта. */
export function goalProgress(
  goal: Goal, balances: Balances, rates: RateTable | undefined, current: Month,
  goals: Goal[] = [goal], operations: Operation[] = [], potential?: Potential,
): GoalProgress {
  const fixed = potential && shareOut(goals, potential.paid, rates, operations)
  const shares = shareOut(goals, balances, rates, operations, potential, fixed).get(goal.id) ?? []
  const saved = shares.length
    ? shares.reduce<number | null>((sum, s) => (sum === null || s.amount === null ? null : sum + s.amount), 0) : goal.saved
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
    short: shares.some((s) => s.short),
    shares,
  }
}
