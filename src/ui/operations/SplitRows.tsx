import { ArrowsSplitIcon, CaretRightIcon, MinusCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { amountToInput, formatAmount } from '../../domain/money'
import { emptyRow, type Split, type SplitRow } from '../../domain/splitDraft'
import type { Category } from '../../domain/types'
import { CategoryIcon, iconOf, REST } from '../shared/CategoryIcon'

/** Что открыто поверх формы: выбор категории или ввод суммы одной части. */
export interface OpenStep { index: number; step: 'category' | 'amount' }

interface Props {
  rows: SplitRow[]
  split: Split
  categories: Category[]
  /** Частые категории: одно нажатие вместо экрана выбора. Видны, пока категория не выбрана. */
  frequent: Category[]
  kind: Category['kind']
  /** Сумма операции: null — ещё не введена. */
  total: number | null
  currency: string
  loading: boolean
  onChange: (rows: SplitRow[]) => void
  onOpen: (step: OpenStep) => void
}

/** Категория операции, а при разбивке — строка с суммой на каждую категорию. */
export function SplitRows({ rows, split, categories, frequent, kind, total, currency, loading, onChange, onOpen }: Props) {
  const { parts, rest, noRate } = split
  const isSplit = rows.length > 1
  const categoryOf = (row: SplitRow) => categories.find((c) => c.id === row.categoryId && c.kind === kind)
  const nameOf = (row: SplitRow) => categoryOf(row)?.name ?? REST

  const add = () => {
    // Первой части один раз подставляем всю сумму, дальше суммы меняет только человек.
    const current = isSplit ? rows : [{ ...rows[0], text: total ? amountToInput(total, currency) : '', currency: '' }]
    onChange([...current, emptyRow()])
    onOpen({ index: rows.length, step: 'category' })
  }

  return (
    <>
      {rows.map((r, i) => {
        const { typed, converted, amount, currency: own } = parts[i]
        return (
          <div className="part" key={i}>
            <button type="button" className="pick" onClick={() => {
              // Иначе ввод с клавиатуры уходит в поле под открытым экраном выбора.
              if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
              onOpen({ index: i, step: 'category' })
            }}>
              <span className="tile"><CategoryIcon name={iconOf(categoryOf(r))} /></span>
              <span>
                {!isSplit && <small className="muted">Категория</small>}
                {nameOf(r)}
                {isSplit && converted && amount !== null && <small className="muted">≈ {formatAmount(amount, currency)}</small>}
              </span>
              {!isSplit && <CaretRightIcon className="glyph caret" aria-hidden="true" />}
            </button>
            {isSplit && (
              <>
                <button type="button" className="share" aria-label={`Сумма: ${nameOf(r)}`} onClick={() => onOpen({ index: i, step: 'amount' })}>
                  {typed === null ? 'Сумма' : formatAmount(typed, own)}
                </button>
                <button type="button" className="remove" aria-label={`Убрать: ${nameOf(r)}`}
                  onClick={() => onChange(rows.filter((_, x) => x !== i))}><MinusCircleIcon className="glyph" weight="fill" /></button>
              </>
            )}
          </div>
        )
      })}

      {!isSplit && !categoryOf(rows[0]) && frequent.length > 0 && (
        <div className="frequent" role="group" aria-label="Частые категории">
          {frequent.map((c) => (
            <button type="button" key={c.id} onClick={() => onChange([{ ...rows[0], categoryId: c.id }])}>
              <span className="tile" aria-hidden="true"><CategoryIcon name={iconOf(c)} /></span>
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      )}

      {isSplit && !!total && !loading && (noRate || rest !== 0) && (
        <p className={`balance${noRate || rest < 0 ? ' error' : ''}`} role="status">
          <WarningCircleIcon className="glyph" weight="fill" aria-hidden="true" />
          <span>
            {noRate ? `Нет курса ${noRate}`
              : rest > 0 ? `Не распределено ${formatAmount(rest, currency)}`
              : `Сверх суммы на ${formatAmount(-rest, currency)}`}
            <small>
              {noRate ? 'Задайте его в «Настройках»'
                : rest > 0 ? 'Запишется в «Прочее»' : 'Уменьшите одну из частей'}
            </small>
          </span>
        </p>
      )}

      <button type="button" className="split" onClick={add}>
        <span className="tile" aria-hidden="true"><ArrowsSplitIcon className="glyph" /></span>
        {isSplit ? 'Добавить категорию' : 'Разбить по категориям'}
      </button>
    </>
  )
}
