import { CheckIcon } from '@phosphor-icons/react'
import { activeRows, type CategoryRow } from '../../domain/budget'
import type { Category } from '../../domain/types'
import { decimalsOf } from '../../domain/money'
import { REST } from '../shared/CategoryIcon'
import { sumsHidden } from '../shared/hiddenSums'
import { shortMoney } from '../shared/shortMoney'

interface Props {
  rows: CategoryRow[]
  rest: { planned: number; spent: number }
  categories: Category[]
  base: string
  onOpen: () => void
}

/** Целые без валюты, от 10 000 — в тысячах или миллионах: иначе число не помещается в кольцо. */
const inRing = (amount: number, currency: string): [number: string, unit?: string] => {
  const whole = Math.round(amount / 10 ** decimalsOf(currency)) || 0
  const size = Math.abs(whole)
  const [divisor, unit] = size >= 999_500 ? [1_000_000, 'млн'] : size >= 10_000 ? [1000, 'тыс.'] : [1, undefined]
  const value = whole / divisor
  return [value.toLocaleString('ru-RU', { maximumFractionDigits: Math.abs(value) < 100 ? 1 : 0 }).replace('-', '−'), unit]
}

/** Кольцо на категорию: заполнение — потрачено, внутри остаток, минус — сверх плана, галочка — потрачено ровно по плану. */
export function CategoryRings({ rows, rest, categories, base, onOpen }: Props) {
  const ring = (key: string, name: string, spent: number, planned: number) => {
    const share = planned ? Math.min(1, spent / planned) : 0
    const amount = shortMoney(planned ? Math.abs(planned - spent) : spent, base)
    const note = !planned ? 'потрачено' : spent > planned ? 'сверх' : 'осталось'
    const [left, scale] = inRing(planned ? planned - spent : spent, base)
    const done = planned > 0 && left === '0'
    const [inside, unit] = !sumsHidden() ? [left, scale] : ['∗∗∗∗']
    const tone = !planned ? 'none' : done ? 'good' : spent > planned ? 'bad' : share >= 0.8 ? 'warn' : 'good'
    return (
      <li key={key}>
        <button type="button" className={tone} onClick={onOpen} aria-label={`${name}: ${note} ${amount}`}>
          <span className="ring">
            <svg viewBox="0 0 72 72" aria-hidden="true">
              <circle cx="36" cy="36" r="32" />
              {share > 0 && <circle cx="36" cy="36" r="32" pathLength="100" strokeDasharray={`${share * 100} 100`} />}
              {/* Число — часть рисунка: крупный шрифт в телефоне не вытолкнет его за кольцо. */}
              {!done && <text x="36" y={unit ? 33 : 36} fontSize={inside.length > 5 ? 14 : 16.5}>{inside}</text>}
              {!done && unit && <text x="36" y="47" fontSize="10.5">{unit}</text>}
            </svg>
            {done && <CheckIcon className="glyph" weight="bold" />}
          </span>
          <span className="caption">{name}</span>
          {!planned && <small className="muted">{note}</small>}
        </button>
      </li>
    )
  }

  return (
    <ul className="rings">
      {/* Крупные статьи каждый месяц похожи, следят за прочим — поэтому оно первое. */}
      {(rest.planned > 0 || rest.spent > 0) && ring('rest', REST, rest.spent, rest.planned)}
      {activeRows(rows).filter((r) => r.planned).map((r) => {
        const category = categories.find((c) => c.id === r.categoryId)
        return ring(r.categoryId, category?.name ?? REST, r.spent, r.planned)
      })}
    </ul>
  )
}
