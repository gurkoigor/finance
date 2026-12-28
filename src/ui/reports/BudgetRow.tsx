import type { ReactNode } from 'react'
import { shortMoney } from '../shared/shortMoney'

interface Props {
  name: string
  icon: ReactNode
  actual: number
  planned: number
  base: string
  /** Доход: получить больше плана — хорошо. */
  income?: boolean
  onClick: () => void
}

/** Строка бюджета: крупно то, что осталось, мелко — сколько из скольки, под ними тонкая полоса. */
export function BudgetRow({ name, icon, actual, planned, base, income, onClick }: Props) {
  const money = (amount: number) => shortMoney(amount, base)
  const left = planned - actual
  const tone = !planned ? 'none' : income ? 'good' : left < 0 ? 'bad' : actual >= planned * 0.8 ? 'warn' : 'good'
  const share = planned ? Math.max(0, Math.min(1, actual / planned)) : 0
  const note = !planned ? (income ? 'получено' : 'потрачено')
    : income ? (left > 0 ? 'ждём' : 'получено') : left < 0 ? 'сверх' : 'осталось'
  const amount = !planned || (income && left <= 0) ? actual : Math.abs(left)

  return (
    <li>
      <button type="button" className={`budget-row ${tone}`} onClick={onClick}>
        <span className="tile" aria-hidden="true">{icon}</span>
        <span className="what">
          {name}
          <small className="muted">{planned ? `${money(actual)} из ${money(planned)}` : 'без плана'}</small>
        </span>
        <span className="left">
          <strong>{money(amount)}</strong>
          <small className="muted">{note}</small>
        </span>
        {planned > 0 && <span className="track" aria-hidden="true"><i style={{ width: `${share * 100}%` }} /></span>}
      </button>
    </li>
  )
}
