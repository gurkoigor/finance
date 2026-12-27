import { CaretRightIcon } from '@phosphor-icons/react'
import { formatMonth, today } from './dates'
import { shortMoney } from './shortMoney'

interface Props {
  planned: number
  spent: number
  base: string
  onOpen: () => void
}

/** Главный ответ экрана: сколько ещё можно потратить в этом месяце. Нажатие открывает бюджет. */
export function MonthCard({ planned, spent, base, onOpen }: Props) {
  const month = today().slice(0, 7)
  const passed = Number(today().slice(8)) / new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
  const left = planned - spent
  const tone = !planned ? 'none' : left < 0 ? 'bad' : spent > planned * passed ? 'warn' : 'good'
  const name = formatMonth(month).split(' ')[0].toLowerCase()

  return (
    <button type="button" className={`card summary month-card ${tone}`} onClick={onOpen}>
      <span className="row-head">
        <span className="muted">
          {!planned ? `Потрачено за ${name}` : left < 0 ? `Сверх плана, ${name}` : `Осталось на ${name}`}
        </span>
        <CaretRightIcon className="glyph muted" aria-hidden="true" />
      </span>
      <span className="figure">
        <strong>{shortMoney(planned ? Math.abs(left) : spent, base)}</strong>
        <span className="muted">{planned ? `из ${shortMoney(planned, base)}` : 'план не задан'}</span>
      </span>
      {planned > 0 && (
        <span className="track" aria-hidden="true">
          <i style={{ width: `${Math.min(1, spent / planned) * 100}%` }} />
          <b style={{ left: `${passed * 100}%` }} />
        </span>
      )}
    </button>
  )
}
