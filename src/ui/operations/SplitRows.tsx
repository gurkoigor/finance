import { ArrowsSplitIcon, CaretRightIcon, MinusCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { formatAmount } from '../../domain/money'
import { emptyRow, type Split, type SplitRow } from '../../domain/splitDraft'
import type { Category } from '../../domain/types'
import { CategoryIcon, iconOf, REST } from '../shared/CategoryIcon'

/** Что открыто поверх формы: выбор категории или ввод суммы одной части. */
export interface OpenStep { index: number; step: 'category' | 'amount' }

interface Props {
  rows: SplitRow[]
  split: Split
  categories: Category[]
  kind: Category['kind']
  /** Сумма операции: null — ещё не введена. */
  total: number | null
  currency: string
  loading: boolean
  onChange: (rows: SplitRow[]) => void
  onOpen: (step: OpenStep) => void
}

/** Категории операции с суммами. Одна категория забирает всю сумму, при нескольких одна из них — остаток. */
export function SplitRows({ rows, split, categories, kind, total, currency, loading, onChange, onOpen }: Props) {
  const { parts, rest, noRate } = split
  const isSplit = rows.length > 1
  const categoryOf = (row: SplitRow) => categories.find((c) => c.id === row.categoryId && c.kind === kind)
  const nameOf = (row: SplitRow) => categoryOf(row)?.name ?? REST

  const add = () => {
    onChange([...rows, emptyRow()])
    onOpen({ index: rows.length, step: 'category' })
  }

  return (
    <>
      {rows.map((r, i) => {
        const { typed, converted, amount, currency: own } = parts[i]
        // Всё распределено — строка остатка не нужна.
        if (isSplit && r.auto && !!total && !amount) return null
        const note = !isSplit ? 'Категория' : r.auto ? 'Остаток' : converted && amount !== null ? `≈ ${formatAmount(amount, currency)}` : ''
        return (
          <div className="part" key={i}>
            <button type="button" className="pick" onClick={() => {
              // Иначе ввод с клавиатуры уходит в поле под открытым экраном выбора.
              if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
              onOpen({ index: i, step: 'category' })
            }}>
              <span className="tile"><CategoryIcon name={iconOf(categoryOf(r))} /></span>
              <span>
                {!isSplit && <small className="muted">{note}</small>}
                {nameOf(r)}
                {isSplit && note && <small className="muted">{note}</small>}
              </span>
              {!isSplit && !total && <CaretRightIcon className="glyph caret" aria-hidden="true" />}
            </button>
            {(isSplit || !!total) && (
              <button type="button" className={r.auto ? `share rest${isSplit ? ' aligned' : ''}` : 'share'} aria-label={`Сумма: ${nameOf(r)}`}
                onClick={() => onOpen({ index: i, step: 'amount' })}>
                {typed === null ? 'Сумма' : formatAmount(typed, own)}
              </button>
            )}
            {!r.auto && (
              <button type="button" className="remove" aria-label={`Убрать: ${nameOf(r)}`}
                onClick={() => onChange(rows.filter((_, x) => x !== i))}><MinusCircleIcon className="glyph" weight="fill" /></button>
            )}
          </div>
        )
      })}

      {isSplit && !!total && !loading && (noRate || rest < 0) && (
        <p className="balance error" role="status">
          <WarningCircleIcon className="glyph" weight="fill" aria-hidden="true" />
          <span>
            {noRate ? `Нет курса ${noRate}` : `Сверх суммы на ${formatAmount(-rest, currency)}`}
            <small>{noRate ? `Впишите часть в ${currency}` : 'Уменьшите одну из частей'}</small>
          </span>
        </p>
      )}

      <button type="button" className="split" onClick={add}>
        <span className="tile" aria-hidden="true"><ArrowsSplitIcon className="glyph" /></span>
        Добавить категорию
      </button>
    </>
  )
}
