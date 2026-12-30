import { amountToInput } from '../../domain/money'
import { setRowSum, type Split, type SplitRow } from '../../domain/splitDraft'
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
          onOpen(!row.auto && !row.text ? { index, step: 'amount' } : null)
        }}
        onClose={() => {
          // Новую часть добавили и передумали выбирать категорию — пустая строка не нужна.
          if (!row.auto && index === rows.length - 1 && !row.categoryId && !row.text) onChange(rows.slice(0, -1))
          onOpen(null)
        }} />
    )

  return (
    <AmountStep title={categories.find((c) => c.id === row.categoryId && c.kind === kind)?.name ?? REST}
      text={row.auto && part.amount ? amountToInput(part.amount, currency) : row.text} currency={part.currency} currencies={[...new Set([currency, part.currency, ...currencies])]}
      total={{ currency, left: split.rest + (row.auto ? 0 : part.amount ?? 0) }} date={date} rates={rates}
      onAccept={(text, own, exact) => {
        // Нетронутый остаток остаётся остатком.
        const same = row.auto && own === currency && text === (part.amount ? amountToInput(part.amount, currency) : '')
        if (!same) {
          const sum = { text, currency: own === currency ? '' : own }
          onChange(setRowSum(rows, index, {
            ...sum, ...(exact ? { saved: { ...sum, entry: currency, date, amount: exact, pinned: true } } : {}),
          }))
        }
        // Сумму вписали раньше категории — сразу спрашиваем категорию.
        onOpen(!same && row.auto && !row.categoryId && text ? { index, step: 'category' } : null)
      }}
      onClose={() => onOpen(null)} />
  )
}
