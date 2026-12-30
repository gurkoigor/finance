/** Превращает то, что введено в форме, в операцию для записи. */
import { allocate } from './money'
import { convertWith } from './rates'
import type { Currency, IsoDate, Leg, Operation, Part, RateTable } from './types'

export interface DraftPart {
  categoryId: string
  budgetId?: string
  /** В валюте чека (или счёта, если она та же). */
  amount: number
  /** Введено в другой валюте; amount — пересчёт. */
  entered?: { currency: Currency; amount: number }
}

interface Common {
  id: string
  date: IsoDate
  note: string
  createdAt: number
}

export type Draft = Common &
  (
    | { kind: 'transfer'; from: Leg; to: Leg }
    | {
        kind: 'expense' | 'income'
        /** Деньги за покупку вернули: суммы вводятся как обычно, расход уменьшается. */
        refund?: boolean
        /** Сколько списано или зачислено по счёту, без знака. */
        leg: Leg
        original?: { currency: Currency; amount: number }
        parts: DraftPart[]
      }
  )

interface Context {
  base: Currency
  rates?: RateTable
  /** Курс не на дату операции. */
  approx: boolean
  previous?: Operation
}

export function buildOperation(draft: Draft, { base, rates, approx, previous }: Context): Operation {
  const common = { id: draft.id, date: draft.date, note: draft.note.trim(), createdAt: draft.createdAt }

  if (draft.kind === 'transfer') {
    const { from, to } = draft
    return {
      ...common,
      kind: 'transfer',
      legs: [{ ...from, amount: -Math.abs(from.amount) }, { ...to, amount: Math.abs(to.amount) }],
      parts: [],
      rateApprox: false,
    }
  }

  const { leg, parts, kind } = draft
  const original = draft.original && draft.original.currency !== leg.currency ? draft.original : undefined
  const entered = original ? original.amount : leg.amount
  if (!parts.length || parts.some((p) => p.amount <= 0)) throw new Error('Суммы частей должны быть больше нуля')
  if (parts.reduce((sum, p) => sum + p.amount, 0) !== entered) throw new Error('Сумма частей не равна итогу')
  if (!(leg.amount > 0)) throw new Error('Введите сумму')

  // Если суммы и дата не менялись, сумма в основной валюте остаётся прежней.
  const before = previous?.legs[0]
  const unchanged =
    previous &&
    previous.kind !== 'transfer' &&
    previous.date === draft.date &&
    before?.currency === leg.currency &&
    Math.abs(before.amount) === leg.amount &&
    previous.original?.currency === original?.currency &&
    previous.original?.amount === original?.amount

  let baseTotal: number | null
  let rateApprox = false
  if (unchanged) {
    baseTotal = Math.abs(previous.parts.reduce((sum, p) => sum + p.baseAmount, 0))
    rateApprox = previous.rateApprox
  } else if (leg.currency === base) baseTotal = leg.amount
  else if (original?.currency === base) baseTotal = original.amount
  else {
    baseTotal = convertWith(rates, leg.amount, leg.currency, base)
    rateApprox = approx
  }
  if (baseTotal === null) throw new Error(`Нет курса ${leg.currency} → ${base}. Он загрузится при подключении к сети`)

  const weights = parts.map((p) => p.amount)
  const inAccount = allocate(leg.amount, weights)
  const inBase = allocate(baseTotal, weights)
  const refund = kind === 'expense' && draft.refund
  const sign = refund ? -1 : 1
  const built: Part[] = parts.map((p, i) => ({
    categoryId: p.categoryId,
    ...(kind === 'expense' && p.budgetId !== undefined ? { budgetId: p.budgetId } : {}),
    amount: inAccount[i] * sign,
    ...(original ? { originalAmount: p.amount } : {}),
    baseAmount: inBase[i] * sign || 0,
    ...(p.entered ? { entered: p.entered } : {}),
  }))

  return {
    ...common,
    kind,
    legs: [{ ...leg, amount: kind === 'expense' && !refund ? -leg.amount : leg.amount }],
    parts: built,
    ...(original ? { original } : {}),
    rateApprox,
  }
}
