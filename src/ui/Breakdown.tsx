import { useState } from 'react'
import { topCategories } from '../domain/ledger'
import type { Category, Operation } from '../domain/types'
import { CategoryIcon, iconOf } from './CategoryIcon'
import { today } from './dates'
import { MonthSwitch } from './MonthSwitch'
import { shortMoney } from './shortMoney'

/** Столько долей получают свой цвет; остальные сливаются в серую. */
const COLORED = 4

/** Из чего сложились расходы или доходы месяца: кольцо долей и список категорий. */
export function Breakdown({ operations, categories, base }: {
  operations: Operation[]
  categories: Category[]
  base: string
}) {
  const [month, setMonth] = useState(today().slice(0, 7))
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const { top } = topCategories(month, operations, Infinity, kind)
  const total = top.reduce((sum, c) => sum + c.amount, 0)
  const color = (i: number) => (i < COLORED ? `var(--series-${i + 1})` : 'var(--control)')
  const percent = (amount: number) =>
    (amount / total).toLocaleString('ru-RU', { style: 'percent', maximumFractionDigits: 0 })
  let offset = 0

  return (
    <>
      <div className="segmented two" role="group" aria-label="Что показывать">
        <button type="button" aria-pressed={kind === 'expense'} onClick={() => setKind('expense')}>Расходы</button>
        <button type="button" aria-pressed={kind === 'income'} onClick={() => setKind('income')}>Доходы</button>
      </div>
      <MonthSwitch month={month} onChange={setMonth} />

      {!total ? (
        <p className="muted">За этот месяц {kind === 'expense' ? 'расходов' : 'доходов'} нет.</p>
      ) : (
        <>
          <section className="card widget">
            <figure className="pie">
              <svg viewBox="0 0 36 36" aria-hidden="true">
                {top.map((c, i) => {
                  const share = (c.amount / total) * 100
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
          </section>
          <ul className="card shares">
            {top.map((c, i) => {
              const category = categories.find((x) => x.id === c.categoryId)
              return (
                <li key={c.categoryId}>
                  <span className="tile" style={{ color: color(i) }} aria-hidden="true">
                    <CategoryIcon name={iconOf(category)} />
                  </span>
                  <span className="what">
                    {category?.name ?? 'Без категории'}
                    <small className="muted">{percent(c.amount)}</small>
                  </span>
                  <strong>{shortMoney(c.amount, base)}</strong>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </>
  )
}
