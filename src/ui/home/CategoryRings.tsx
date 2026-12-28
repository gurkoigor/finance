import { InfinityIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { activeRows, type CategoryRow } from '../../domain/budget'
import type { Category } from '../../domain/types'
import { CategoryIcon, iconOf, REST } from '../shared/CategoryIcon'
import { shortMoney } from '../shared/shortMoney'

interface Props {
  rows: CategoryRow[]
  rest: { planned: number; spent: number }
  categories: Category[]
  base: string
  onOpen: () => void
}

/** Кольцо на категорию: заполнение — потрачено, под ним остаток или перерасход. */
export function CategoryRings({ rows, rest, categories, base, onOpen }: Props) {
  const ring = (key: string, name: string, icon: ReactNode, spent: number, planned: number) => {
    const share = planned ? Math.min(1, spent / planned) : 0
    const tone = !planned ? 'none' : spent > planned ? 'bad' : share >= 0.8 ? 'warn' : 'good'
    const amount = shortMoney(planned ? Math.abs(planned - spent) : spent, base)
    const note = !planned ? 'потрачено' : spent > planned ? 'сверх' : 'осталось'
    return (
      <li key={key}>
        <button type="button" className={tone} onClick={onOpen} aria-label={`${name}: ${note} ${amount}`}>
          <span className="ring">
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <circle cx="18" cy="18" r="16" />
              {share > 0 && <circle cx="18" cy="18" r="16" pathLength="100" strokeDasharray={`${share * 100} 100`} />}
            </svg>
            {icon}
          </span>
          <span className="caption">{name}</span>
          <strong>{amount}</strong>
          <small className="muted">{note}</small>
        </button>
      </li>
    )
  }

  return (
    <ul className="rings">
      {/* Крупные статьи каждый месяц похожи, следят за прочим — поэтому оно первое. */}
      {(rest.planned > 0 || rest.spent > 0) && ring('rest', REST,
        <InfinityIcon className="glyph" weight="bold" />, rest.spent, rest.planned)}
      {activeRows(rows).filter((r) => r.planned).map((r) => {
        const category = categories.find((c) => c.id === r.categoryId)
        return ring(r.categoryId, category?.name ?? REST,
          <CategoryIcon name={iconOf(category)} />, r.spent, r.planned)
      })}
    </ul>
  )
}
