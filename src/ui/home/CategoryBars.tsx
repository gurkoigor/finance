import { CaretDownIcon, CheckIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { activeRows, planState, type CategoryRow } from '../../domain/budget'
import { decimalsOf } from '../../domain/money'
import type { Category } from '../../domain/types'
import { REST } from '../shared/CategoryIcon'
import { sumsHidden } from '../shared/hiddenSums'
import { shortMoney } from '../shared/shortMoney'

const OPEN_KEY = 'homeCategoriesOpen'

interface Props {
  rows: CategoryRow[]
  rest: { planned: number; spent: number }
  categories: Category[]
  base: string
  /** «Прочее» — пустая категория вместе с категориями без плана. */
  onOpen: (categoryId: string, also?: string[]) => void
}

/** Целые без валюты: она уже есть в сумме над строками. */
const whole = (amount: number, currency: string) => {
  const value = Math.round(amount / 10 ** decimalsOf(currency)) || 0
  return `${value < 0 ? '−' : ''}${sumsHidden() ? '∗∗∗∗' : Math.abs(value).toLocaleString('ru-RU')}`
}

/** Категория в строку: полоса — потрачено, число — остаток, минус — сверх плана, галочка — ровно по плану.
 * Свёрнуто видны «Прочее» и то, что требует внимания; остальное идёт по плану и ждёт под строкой «Ещё». */
export function CategoryBars({ rows, rest, categories, base, onOpen }: Props) {
  /** Развёрнут ли список, помнит это устройство. */
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) === '1')
  const toggle = () => {
    if (open) localStorage.removeItem(OPEN_KEY)
    else localStorage.setItem(OPEN_KEY, '1')
    setOpen(!open)
  }

  const unit = 10 ** decimalsOf(base)
  const active = activeRows(rows)
  const planned = active.filter((r) => r.planned)
  const unplanned = active.filter((r) => !r.planned && r.categoryId).map((r) => r.categoryId)
  const alarming = planned.filter((r) => ['over', 'close'].includes(planState(r, unit)))
  const calm = planned.filter((r) => !alarming.includes(r))
  // «Прочее» первым: крупные статьи каждый месяц похожи, следят за ним.
  const hasRest = rest.planned > 0 || rest.spent > 0
  // Одну строку прятать незачем: «Ещё 1» займёт столько же места.
  const folding = calm.length > 1

  const bar = (key: string, name: string, row: { planned: number; spent: number }, onClick: () => void) => {
    const { planned, spent } = row
    const state = planState(row, unit)
    const left = planned - spent
    const label = state === 'none' ? `потрачено ${shortMoney(spent, base)}`
      : state === 'done' ? 'потрачено по плану'
      : `${left < 0 ? 'сверх плана' : 'осталось'} ${shortMoney(Math.abs(left), base)}`
    return (
      <li key={key}>
        <button type="button" className={state} onClick={onClick} aria-label={`${name}: ${label}`}>
          <span className="name">{name}</span>
          {state === 'none' ? <small className="muted">потрачено</small> : (
            <span className="track"><i style={{ width: `${Math.max(0, Math.min(1, spent / planned)) * 100}%` }} /></span>
          )}
          {state === 'done' ? <CheckIcon className="glyph" weight="bold" /> : <strong>{whole(state === 'none' ? spent : left, base)}</strong>}
        </button>
      </li>
    )
  }
  const category = (r: CategoryRow) =>
    bar(r.categoryId, categories.find((c) => c.id === r.categoryId)?.name ?? REST, r, () => onOpen(r.categoryId))

  return (
    <ul className="category-bars">
      {hasRest && bar('rest', REST, rest, () => onOpen('', unplanned))}
      {alarming.map(category)}
      {(!folding || open) && calm.map(category)}
      {folding && (
        <li>
          <button type="button" className="fold" aria-expanded={open} onClick={toggle}>
            <span>{open ? 'Свернуть' : hasRest || alarming.length ? `Ещё ${calm.length} по плану` : `Категории по плану: ${calm.length}`}</span>
            <CaretDownIcon className="glyph" aria-hidden="true" />
          </button>
        </li>
      )}
    </ul>
  )
}
