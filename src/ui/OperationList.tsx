import { ArrowsLeftRightIcon } from '@phosphor-icons/react'
import { formatAmount } from '../domain/money'
import type { Account, Category, Operation } from '../domain/types'
import { CategoryIcon, iconOf } from './CategoryIcon'
import { formatDate } from './dates'

interface Props {
  operations: Operation[]
  accounts: Account[]
  categories: Category[]
  /** Дата в строке — для списка без заголовков по дням. */
  withDate?: boolean
  onOpen: (operation: Operation) => void
}

export const newestFirst = (a: Operation, b: Operation) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt

export function OperationList({ operations, accounts, categories, withDate, onOpen }: Props) {
  const account = (id: string) => accounts.find((a) => a.id === id)?.name ?? '—'
  const category = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Без категории'

  const title = (op: Operation) =>
    op.kind === 'transfer'
      ? op.legs[0].accountId === op.legs[1].accountId
        ? `Обмен ${op.legs[0].currency} → ${op.legs[1].currency}`
        : `${account(op.legs[0].accountId)} → ${account(op.legs[1].accountId)}`
      : [...new Set(op.parts.map((p) => category(p.categoryId)))].join(', ')

  return (
    <ul className="card">
      {operations.map((op) => (
        <li key={op.id}>
          <button className="account operation" onClick={() => onOpen(op)}>
            <span className="tile" aria-hidden="true">
              {op.kind === 'transfer' ? <ArrowsLeftRightIcon className="glyph" /> : <CategoryIcon name={iconOf(categories.find((c) => c.id === op.parts[0]?.categoryId))} />}
            </span>
            <span className="what">
              {title(op)}
              <small className="muted">
                {[withDate ? formatDate(op.date) : '', op.kind !== 'transfer' || op.legs[0].accountId === op.legs[1].accountId ? account(op.legs[0].accountId) : '', op.note]
                  .filter(Boolean).join(' · ')}
              </small>
            </span>
            <span className="amounts">
              {op.legs.map((l, i) => (
                <span key={i} className={l.amount > 0 ? 'plus' : undefined}>
                  {l.amount > 0 ? '+' : ''}{formatAmount(l.amount, l.currency)}
                </span>
              ))}
              {op.original && <small className="muted">{formatAmount(op.original.amount, op.original.currency)}</small>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
