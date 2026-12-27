import type { ReactNode } from 'react'
import { today } from './dates'
import { shortMoney } from './shortMoney'

interface Props {
  name: string
  icon?: ReactNode
  actual: number
  planned: number
  base: string
  /** У доходов перевыполнение — это хорошо: без красного и без подписи. */
  income?: boolean
  month: string
}

/** Расходы: «всего» сверху, в убывающей полосе «доступно» и «потрачено». Риска — сегодняшний день. */
export function PlanBar({ name, icon, actual, planned, base, income, month }: Props) {
  const money = (amount: number) => shortMoney(amount, base)
  const over = income ? 0 : Math.max(0, actual - planned)
  const share = (part: number) => `${Math.max(0, Math.min(100, planned ? (part / planned) * 100 : 0))}%`
  // Доходы растут к плану, расходы убывают: закрашено то, что ещё доступно.
  const fill = income ? (planned ? share(actual) : actual ? '100%' : '0%') : share(planned - actual)
  const now = today()
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  const passed = Number(now.slice(8, 10)) / days

  return (
    <div className="plan-bar">
      <p className="plan-head">
        {icon}
        <span>{name}</span>
        <strong>
          {income ? <>{money(actual)}<span className="muted"> / {money(planned)}</span></> : money(planned)}
        </strong>
      </p>
      <span className={`meter${income ? ' income' : ''}${over ? ' spent-out' : ''}`}>
        <i style={{ width: over ? '100%' : fill }} />
        {now.startsWith(month) && (
          <b style={{ left: `${(income ? passed : 1 - passed) * 100}%` }} />
        )}
        {!income && (planned > 0 || actual > 0) && (
          <small>
            <span>{over ? `перерасход ${money(over)}` : `доступно ${money(planned - actual)}`}</span>
            <span>потрачено {money(actual)}</span>
          </small>
        )}
      </span>
    </div>
  )
}
