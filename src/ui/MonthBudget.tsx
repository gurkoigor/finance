import { TargetIcon, WarningIcon } from '@phosphor-icons/react'
import { today } from './dates'
import { PlanBar } from './PlanBar'
import { shortMoney } from './shortMoney'

interface Props {
  planned: number
  profit: { actual: number; planned: number }
  spent: number
  base: string
  /** Категории, где потрачено больше плана. */
  overspentNames: string[]
  onOpen: () => void
}

/** Расходы месяца против плана одной полосой и прибыль. */
export function MonthBudget({ profit, planned, spent, base, overspentNames, onOpen }: Props) {
  const over = planned > 0 && spent > planned

  return (
    <section className="card widget">
      <div className="head">
        <h2 className="title"><TargetIcon className="glyph" weight="bold" />Месячный бюджет</h2>
        <button className="quiet" onClick={onOpen}>{planned ? 'Открыть' : 'Задать'}</button>
      </div>
      {planned === 0 ? (
        <p className="muted">План на этот месяц не задан. Потрачено {shortMoney(spent, base)}.</p>
      ) : (
        <PlanBar name="Все расходы" actual={spent} planned={planned} base={base} month={today().slice(0, 7)} />
      )}
      {planned > 0 && (over || overspentNames.length > 0) && (
        <p className="warning">
          <WarningIcon className="glyph" weight="fill" />
          {over ? 'Бюджет месяца превышен' : `Перерасход: ${overspentNames.join(', ')}`}
        </p>
      )}
      <p className="pair-line">
        <span>Прибыль</span>
        <strong>{shortMoney(profit.actual, base)}<span className="muted"> / {shortMoney(profit.planned, base)}</span></strong>
      </p>
    </section>
  )
}
