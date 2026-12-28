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
  /** Часть, как она записана: пока её не тронули, пересчёт остаётся прежним. */
  saved?: { text: string; currency: string; entry: string; date: string; amount: number }
}

export const emptyRow = (): SplitRow => ({ categoryId: '', text: '', currency: '' })

/** Части записанной операции — для правки. */
export function rowsOf(operation?: Operation): SplitRow[] {
  if (!operation?.parts.length) return [emptyRow()]
  const entry = operation.original?.currency ?? operation.legs[0].currency
  return operation.parts.map((p) => {
    const amount = p.originalAmount ?? Math.abs(p.amount)
    const text = p.entered ? amountToInput(p.entered.amount, p.entered.currency) : amountToInput(amount, entry)
    const currency = p.entered?.currency ?? ''
    return { categoryId: p.categoryId, text, currency, saved: { text, currency, entry, date: operation.date, amount } }
  })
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
    const untouched = s && s.text === r.text && s.currency === r.currency && s.entry === entry && s.date === date
    const amount = untouched ? s.amount : typed === null ? null : convertWith(rates, typed, currency, entry)
    return { categoryId: r.categoryId, currency, typed, converted, amount }
  })
  const { amounts, rest } = checkSplit(total, read)
  return {
    parts: read.map((p, i) => ({ ...p, amount: amounts[i] })),
    rest,
    /** Валюта, в которой сумму ввели, а курса нет. */
    noRate: read.find((p) => p.converted && p.amount === null && p.typed !== null)?.currency,
  }
}

export type Split = ReturnType<typeof readSplit>

/** Части для записи. Нераспределённое уходит в «Без категории», об этом форма предупреждает заранее. */
export function splitParts({ parts, rest, noRate }: Split, currency: Currency, nameOf: (categoryId: string) => string): DraftPart[] {
  if (noRate) throw new Error(`Нет курса ${noRate}: задайте его в «Настройках»`)
  const result = parts.map((p): DraftPart => {
    if (!p.amount || p.amount <= 0) throw new Error(`Введите сумму: ${nameOf(p.categoryId)}`)
    return {
      categoryId: p.categoryId,
      amount: p.amount,
      ...(p.converted ? { entered: { currency: p.currency, amount: p.typed! } } : {}),
    }
  })
  if (rest < 0) throw new Error(`Части больше суммы на ${formatAmount(-rest, currency)}`)
  return rest > 0 ? [...result, { categoryId: '', amount: rest }] : result
}
