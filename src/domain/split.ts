export interface Share {
  /** В валюте суммы операции; null — ещё не введено или нет курса. */
  amount: number | null
  /** Введено в другой валюте и пересчитано по курсу. */
  converted: boolean
}

/**
 * Сверяет части с суммой операции. rest > 0 — не распределено, rest < 0 — сверх суммы.
 * Расхождение в копейку на каждую пересчитанную часть — округление курса, его берёт на себя такая часть.
 */
export function checkSplit(total: number, shares: Share[]): { amounts: (number | null)[]; rest: number } {
  const amounts = shares.map((s) => s.amount)
  const rest = total - amounts.reduce<number>((sum, a) => sum + (a ?? 0), 0)
  const converted = shares.filter((s) => s.converted && s.amount !== null).length
  const complete = amounts.every((a) => a !== null)
  if (rest === 0 || !complete || Math.abs(rest) > converted) return { amounts, rest }
  const index = shares.map((s) => s.converted && s.amount! + rest > 0).lastIndexOf(true)
  if (index < 0) return { amounts, rest }
  amounts[index]! += rest
  return { amounts, rest: 0 }
}
