import { CaretLeftIcon, CaretRightIcon, ChartPieSliceIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { flowHistory, type CategorySlice } from '../../domain/history'
import { topCategories } from '../../domain/ledger'
import type { Category, Operation } from '../../domain/types'
import { CategoryIcon, iconOf, REST } from '../shared/CategoryIcon'
import { addMonths, thisMonth } from '../shared/dates'
import { MonthChart } from './MonthChart'
import { MonthSwitch } from './MonthSwitch'
import { shortMoney } from '../shared/shortMoney'

/** Столько долей получают свой цвет; остальные сливаются в серую. */
const COLORED = 4

/** Столько месяцев видно столбиками. */
const BARS = 9

const SCOPES = { month: 'Месяц', year: 'Год', all: 'Всё время' } as const

/** Из чего сложились расходы или доходы месяца: кольцо долей и список категорий. */
export function Breakdown({ operations, categories, base, onOpenCategory }: {
  operations: Operation[]
  categories: Category[]
  base: string
  onOpenCategory: (slice: CategorySlice) => void
}) {
  const [month, setMonth] = useState(thisMonth())
  const [scope, setScope] = useState<keyof typeof SCOPES>('month')
  const year = month.slice(0, 4)
  const prefix = { month, year, all: '' }[scope]
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const { top } = topCategories(prefix, operations, Infinity, kind)
  const total = top.reduce((sum, c) => sum + c.amount, 0)
  // Доли — от потраченного; категория, где вернули больше, чем потратили, в кольцо не входит.
  const gross = top.reduce((sum, c) => sum + Math.max(0, c.amount), 0)
  const color = (i: number) => (i < COLORED ? `var(--series-${i + 1})` : 'var(--control)')
  const percent = (amount: number) =>
    (amount / gross).toLocaleString('ru-RU', { style: 'percent', maximumFractionDigits: 0 })
  let offset = 0
  // Столбики заканчиваются нынешним месяцем, а если выбран более старый или будущий — им.
  const now = thisMonth()
  const last = month > now || month < addMonths(now, 1 - BARS) ? month : now
  const months = Array.from({ length: BARS }, (_, i) => addMonths(last, i + 1 - BARS))
  const bars = scope === 'month' && (
    <MonthChart months={months} base={base} selected={months.indexOf(month)} onSelect={(i) => setMonth(months[i])}
      series={[{
        name: kind === 'expense' ? 'Расходы' : 'Доходы',
        color: kind === 'expense' ? 'var(--accent)' : 'var(--positive)',
        values: flowHistory(operations, months)[kind],
      }]} />
  )

  return (
    <>
      <div className="segmented two" role="group" aria-label="Что показывать">
        <button type="button" aria-pressed={kind === 'expense'} onClick={() => setKind('expense')}>Расходы</button>
        <button type="button" aria-pressed={kind === 'income'} onClick={() => setKind('income')}>Доходы</button>
      </div>
      <div className="segmented" role="group" aria-label="Период">
        {(Object.keys(SCOPES) as (keyof typeof SCOPES)[]).map((key) => (
          <button key={key} type="button" aria-pressed={key === scope} onClick={() => setScope(key)}>{SCOPES[key]}</button>
        ))}
      </div>
      {scope === 'month' && <MonthSwitch month={month} onChange={setMonth} />}
      {scope === 'year' && (
        <div className="month-switch">
          <button aria-label="Предыдущий год" onClick={() => setMonth(addMonths(month, -12))}>
            <CaretLeftIcon className="glyph" weight="bold" />
          </button>
          <strong>{year}</strong>
          <button aria-label="Следующий год" onClick={() => setMonth(addMonths(month, 12))}>
            <CaretRightIcon className="glyph" weight="bold" />
          </button>
        </div>
      )}

      {!top.length ? (
        <section className="empty-report">
          <span className="empty-art" aria-hidden="true"><ChartPieSliceIcon weight="duotone" /></span>
          <h2>Пока нет данных</h2>
          <p className="muted">Добавьте {kind === 'expense' ? 'расходы' : 'доходы'} за этот период — здесь появится разбивка по категориям.</p>
          {bars}
        </section>
      ) : (
        <>
          <section className="card widget">
            <figure className="pie">
              <svg viewBox="0 0 36 36" aria-hidden="true">
                {top.map((c, i) => {
                  const share = gross ? (Math.max(0, c.amount) / gross) * 100 : 0
                  const start = offset
                  offset += share
                  return (
                    <circle key={c.categoryId} cx="18" cy="18" r="15" pathLength="100" stroke={color(i)}
                      strokeDasharray={`${Math.max(0, share - (top.length > 1 ? 0.6 : 0))} 100`} strokeDashoffset={-start} />
                  )
                })}
              </svg>
              <figcaption>
                <strong>{shortMoney(total, base)}</strong>
                <span className="muted">{kind === 'expense' ? 'потрачено' : 'получено'}</span>
              </figcaption>
            </figure>
            {bars}
          </section>
          <ul className="card shares">
            {top.map((c, i) => {
              const category = categories.find((x) => x.id === c.categoryId)
              return (
                <li key={c.categoryId}>
                  <button type="button" className="account operation"
                    onClick={() => onOpenCategory({ kind, period: prefix, categoryId: c.categoryId })}>
                    <span className="tile" style={{ color: color(i) }} aria-hidden="true">
                      <CategoryIcon name={iconOf(category)} />
                    </span>
                    <span className="what">
                      {category?.name ?? REST}
                      <small className="muted">{c.amount > 0 ? percent(c.amount) : 'возврат'}</small>
                    </span>
                    <strong>{shortMoney(c.amount, base)}</strong>
                    <CaretRightIcon className="glyph caret" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </>
  )
}
