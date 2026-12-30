import type { DraftPart } from './entry'
import { amountToInput, formatAmount, parseAmount } from './money'
import { convertWith } from './rates'
import { checkSplit } from './split'
import type { Currency, Operation, RateTable } from './types'

/** Одна часть операции, пока её вводят. */
export interface SplitRow {
  categoryId: string
  text: string
  /** Пусто — валюта суммы операции. */
  currency: string
  /** Часть забирает всё, что не занято остальными. Такая часть всегда одна; единственная — это вся сумма. */
  auto?: boolean
  /** Часть, как она записана: пока её не тронули, пересчёт остаётся прежним. pinned — курс задан человеком, он не зависит от даты. */
  saved?: { text: string; currency: string; entry: string; date: string; amount: number; pinned?: boolean }
}

export const emptyRow = (): SplitRow => ({ categoryId: '', text: '', currency: '' })
export const restRow = (categoryId = ''): SplitRow => ({ ...emptyRow(), categoryId, auto: true })

/** Сумма, вписанная в часть. Из остатка она становится обычной, а новый остаток идёт в «Прочее». */
export function setRowSum(rows: SplitRow[], index: number, sum: Pick<SplitRow, 'text' | 'currency' | 'saved'>): SplitRow[] {
  const { auto, ...row } = rows[index]
  if (auto && !sum.text) return rows
  const next = rows.map((r, i) => (i === index ? { ...row, saved: undefined, ...sum } : r))
  return auto ? [...next, restRow()] : next
}

/** Части записанной операции — для правки. */
export function rowsOf(operation?: Operation): SplitRow[] {
  if (!operation?.parts.length) return [restRow()]
  const entry = operation.original?.currency ?? operation.legs[0].currency
  // Остаток — последняя часть, введённая в валюте суммы: при правке остальных меняется она.
  const rest = operation.parts.map((p) => !p.entered).lastIndexOf(true)
  const rows = operation.parts.map((p, i): SplitRow => {
    if (i === rest) return restRow(p.categoryId)
    const amount = p.originalAmount ?? Math.abs(p.amount)
    const text = p.entered ? amountToInput(p.entered.amount, p.entered.currency) : amountToInput(amount, entry)
    const currency = p.entered?.currency ?? ''
    return { categoryId: p.categoryId, text, currency, saved: { text, currency, entry, date: operation.date, amount } }
  })
  return rest < 0 ? [...rows, restRow()] : rows
}

/** Пересчитывает части в валюту суммы и сверяет с ней. total — сумма операции. */
export function readSplit(rows: SplitRow[], input: { total: number; currency: Currency; date: string; rates?: RateTable }) {
  const { total, currency: entry, date, rates } = input
  const read = rows.map((r) => {
    const currency = r.currency || entry
    const typed = parseAmount(r.text, currency)
    const converted = currency !== entry
    const s = r.saved
    // Нетронутую часть старой операции по новому курсу не пересчитываем.
    const untouched = s && s.text === r.text && s.currency === r.currency && s.entry === entry && (s.pinned || s.date === date)
    const amount = untouched ? s.amount : typed === null ? null : convertWith(rates, typed, currency, entry)
    return { categoryId: r.categoryId, auto: !!r.auto, currency, typed, converted, amount }
  })
  const { amounts, rest: free } = checkSplit(total, read.filter((p) => !p.auto))
  const taken = Math.max(0, free)
  const auto = read.findIndex((p) => p.auto)
  return {
    parts: read.map((p, i) => (p.auto ? { ...p, typed: taken, amount: taken } : { ...p, amount: amounts[i - (auto >= 0 && auto < i ? 1 : 0)] })),
    /** Осталось на часть-остаток; меньше нуля — части больше суммы. */
    rest: free,
    /** Валюта, в которой сумму ввели, а курса нет. */
    noRate: read.find((p) => p.converted && p.amount === null && p.typed !== null)?.currency,
  }
}

export type Split = ReturnType<typeof readSplit>

/** Части для записи; остаток, на который ничего не пришлось, не пишется. */
export function splitParts({ parts, rest, noRate }: Split, currency: Currency, nameOf: (categoryId: string) => string): DraftPart[] {
  if (noRate) throw new Error(`Нет курса ${noRate}: впишите часть в ${currency}`)
  if (rest < 0) throw new Error(`Части больше суммы на ${formatAmount(-rest, currency)}`)
  // Остаток пишется последним: по этому месту его узнают при правке, см. rowsOf.
  return [...parts.filter((p) => !p.auto), ...parts.filter((p) => p.auto && p.amount)].map((p): DraftPart => {
    if (!p.amount || p.amount <= 0) throw new Error(`Введите сумму: ${nameOf(p.categoryId)}`)
    return {
      categoryId: p.categoryId,
      amount: p.amount,
      ...(p.converted ? { entered: { currency: p.currency, amount: p.typed! } } : {}),
    }
  })
}
