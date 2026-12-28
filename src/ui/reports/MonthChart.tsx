import { useLayoutEffect, useRef } from 'react'
import { scaleMarks } from '../../domain/history'
import { decimalsOf } from '../../domain/money'
import type { Month } from '../../domain/types'
import { formatMonth } from '../shared/dates'
import { sumsHidden } from '../shared/hiddenSums'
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
  /** Крупный график со шкалой и линией роста по первому ряду. */
  tall?: boolean
  names?: { tick: (period: string) => string; full: (period: string) => string }
}

const shortMonth = (month: Month) =>
  new Date(`${month}-15`).toLocaleDateString('ru-RU', { month: 'short' }).slice(0, 3)

/** «90 тыс.» — для шкалы, где важен порядок, а не точность. */
const shortScale = (amount: number, currency: string) =>
  (sumsHidden() ? '∗∗∗∗' : (amount / 10 ** decimalsOf(currency)).toLocaleString('ru-RU', { notation: 'compact', maximumFractionDigits: 1 }))

/** Столбики по месяцам от нулевой линии; нажатие на месяц показывает его цифры. */
export function MonthChart({ months, series, base, selected, onSelect, names, tall }: Props) {
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null)
  // Над самым высоким столбиком остаётся место для точки.
  const top = Math.max(0, ...all) * (tall ? 1.04 : 1)
  const bottom = Math.min(0, ...all)
  const span = top - bottom || 1
  const zero = (-bottom / span) * 100
  const heightOf = (value: number) => ((value - bottom) / span) * 100
  const marks = tall ? scaleMarks(bottom, top) : []
  const line = tall ? series[0].values : []
  // Длинный период прокручивается и открывается на последних месяцах.
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth
  }, [months.length])

  const chart = (
    <div ref={scroller} className={`chart${tall ? ' tall' : ''}${months.length > 6 ? ' dense' : ''}${months.length > 12 ? ' long' : ''}`}>
      {months.map((month, i) => (
        <button key={month} type="button" aria-pressed={i === selected} onClick={() => onSelect(i)}
          aria-label={`${(names?.full ?? formatMonth)(month)}: ${series.map((s) =>
            `${s.name} ${s.values[i] === null ? 'нет данных' : shortMoney(s.values[i]!, base)}`).join(', ')}`}>
          <span className="plot" aria-hidden="true">
            {marks.map((m) => m !== 0 && <span className="axis mark" key={m} style={{ bottom: `${heightOf(m)}%` }} />)}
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
            {typeof line[i] === 'number' && typeof line[i + 1] === 'number' && (
              <svg className="rise" viewBox="0 0 100 100" preserveAspectRatio="none">
                <line x1="0" y1={100 - heightOf(line[i])} x2="100" y2={100 - heightOf(line[i + 1]!)} />
              </svg>
            )}
            {typeof line[i] === 'number' && <b className="peak" style={{ bottom: `${heightOf(line[i])}%` }} />}
          </span>
          <span className="tick" aria-hidden="true">{names ? names.tick(month) : months.length > 12 && month.endsWith('-01') ? month.slice(0, 4) : shortMonth(month)}</span>
        </button>
      ))}
    </div>
  )
  if (!tall) return chart
  return (
    <div className="chart-scale">
      <div className="scale" aria-hidden="true">
        {marks.map((m) => <span key={m} style={{ bottom: `${heightOf(m)}%` }}>{shortScale(m, base)}</span>)}
      </div>
      {chart}
    </div>
  )
}
