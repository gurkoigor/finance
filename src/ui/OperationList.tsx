import { ArrowsLeftRightIcon } from '@phosphor-icons/react'
import type { Account, Category, Operation } from '../domain/types'
import { CategoryIcon, iconOf } from './CategoryIcon'
import { dayTitle } from './dates'
import { shortMoney } from './shortMoney'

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

  const title = (op: Operation) => [...new Set(op.parts.map((p) => category(p.categoryId)))].join(', ')

  /** Перевод — маршрутом: сверху откуда, снизу куда, у каждого своя сумма. */
  const route = (op: Operation) => {
    const [from, to] = op.legs
    const exchange = from.accountId === to.accountId
    return (
      <span className="route">
        <small className="muted">
          {[exchange ? 'Обмен валюты' : 'Перевод', withDate ? dayTitle(op.date) : '', op.note].filter(Boolean).join(' · ')}
        </small>
        {[from, to].map((leg, i) => (
          <span className="stop" key={i}>
            <i aria-hidden="true" />
            <span className="name">
              <span className="sr">{i ? 'Куда: ' : 'Откуда: '}</span>
              {exchange ? `${account(leg.accountId)} · ${leg.currency}` : account(leg.accountId)}
            </span>
            <span className="sum">{shortMoney(Math.abs(leg.amount), leg.currency)}</span>
          </span>
        ))}
      </span>
    )
  }

  return (
    <ul className="card">
      {operations.map((op) => (
        <li key={op.id}>
          <button className="account operation" onClick={() => onOpen(op)}>
            <span className="tile" aria-hidden="true">
              {op.kind === 'transfer' ? <ArrowsLeftRightIcon className="glyph" /> : <CategoryIcon name={iconOf(categories.find((c) => c.id === op.parts[0]?.categoryId))} />}
            </span>
            {op.kind === 'transfer' ? route(op) : (
              <>
                <span className="what">
                  {title(op)}
                  <small className="muted">
                    {[withDate ? dayTitle(op.date) : '', account(op.legs[0].accountId), op.note].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <span className="amounts">
                  <span className={op.legs[0].amount > 0 ? 'plus' : undefined}>
                    {op.legs[0].amount > 0 ? '+' : ''}{shortMoney(op.legs[0].amount, op.legs[0].currency)}
                  </span>
                  {op.original && <small className="muted">{shortMoney(op.original.amount, op.original.currency)}</small>}
                </span>
              </>
            )}
          </button>
        </li>
      ))}
    </ul>
  )
}
