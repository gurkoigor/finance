import type { Split, SplitRow } from '../../domain/splitDraft'
import type { Category, RateTable } from '../../domain/types'
import { AmountStep } from './AmountStep'
import { CategoryPicker } from '../shared/CategoryPicker'
import type { OpenStep } from './SplitRows'
import { REST } from '../shared/CategoryIcon'

interface Props {
  open: OpenStep
  rows: SplitRow[]
  split: Split
  categories: Category[]
  kind: Category['kind']
  /** Валюта суммы операции. */
  currency: string
  currencies: string[]
  date: string
  rates?: RateTable
  onChange: (rows: SplitRow[]) => void
  onOpen: (step: OpenStep | null) => void
}

/** Экран поверх формы: категория или сумма одной части. */
export function SplitStep({ open: { index, step }, rows, split, categories, kind, currency, currencies, date, rates, onChange, onOpen }: Props) {
  const row = rows[index]
  const part = split.parts[index]
  const change = (patch: Partial<SplitRow>) => onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)))

  if (step === 'category')
    return (
      <CategoryPicker categories={categories} kind={kind} value={row.categoryId}
        onPick={(categoryId) => {
          change({ categoryId })
          // У новой части сразу спрашиваем сумму.
          onOpen(rows.length > 1 && !row.text ? { index, step: 'amount' } : null)
        }}
        onClose={() => {
          // Новую часть добавили и передумали выбирать категорию — пустая строка не нужна.
          if (index > 0 && index === rows.length - 1 && !row.categoryId && !row.text) onChange(rows.slice(0, -1))
          onOpen(null)
        }} />
    )

  return (
    <AmountStep title={categories.find((c) => c.id === row.categoryId && c.kind === kind)?.name ?? REST}
      text={row.text} currency={part.currency} currencies={[...new Set([currency, part.currency, ...currencies])]}
      total={{ currency, left: split.rest + (part.amount ?? 0) }} date={date} rates={rates}
      onAccept={(text, own) => {
        change({ text, currency: own === currency ? '' : own })
        onOpen(null)
      }}
      onClose={() => onOpen(null)} />
  )
}
