import { useLayoutEffect, useRef } from 'react'
import type { Month } from '../../domain/types'
import { formatMonth } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'

export interface Series {
  name: string
  color: string
  values: (number | null)[]
}

interface Props {
  months: Month[]
  series: Series[]
  base: string
  selected: number
  onSelect: (index: number) => void
  /** Подписи, если столбики — не месяцы. */
  names?: { tick: (period: string) => string; full: (period: string) => string }
}

const shortMonth = (month: Month) =>
  new Date(`${month}-15`).toLocaleDateString('ru-RU', { month: 'short' }).replace('.', '')

/** Столбики по месяцам от нулевой линии; нажатие на месяц показывает его цифры. */
export function MonthChart({ months, series, base, selected, onSelect, names }: Props) {
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null)
  const top = Math.max(0, ...all)
  const bottom = Math.min(0, ...all)
  const span = top - bottom || 1
  const zero = (-bottom / span) * 100
  // Длинный период прокручивается и открывается на последних месяцах.
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth
  }, [months.length])

  return (
    <div ref={scroller} className={`chart${months.length > 6 ? ' dense' : ''}${months.length > 12 ? ' long' : ''}`}>
      {months.map((month, i) => (
        <button key={month} type="button" aria-pressed={i === selected} onClick={() => onSelect(i)}
          aria-label={`${(names?.full ?? formatMonth)(month)}: ${series.map((s) =>
            `${s.name} ${s.values[i] === null ? 'нет данных' : shortMoney(s.values[i]!, base)}`).join(', ')}`}>
          <span className="plot" aria-hidden="true">
            <span className="axis" style={{ bottom: `${zero}%` }} />
            {series.map((s) => {
              const value = s.values[i]
              return (
                <span className="slot" key={s.name}>
                  {value !== null && (
                    <i className={value < 0 ? 'down' : undefined} style={{
                      background: s.color,
                      height: `${(Math.abs(value) / span) * 100}%`,
                      bottom: `${value < 0 ? zero - (Math.abs(value) / span) * 100 : zero}%`,
                    }} />
                  )}
                </span>
              )
            })}
          </span>
          <span className="tick" aria-hidden="true">{names ? names.tick(month) : months.length > 12 && month.endsWith('-01') ? month.slice(0, 4) : shortMonth(month)}</span>
        </button>
      ))}
    </div>
  )
}
