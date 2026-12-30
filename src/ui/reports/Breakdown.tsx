import { CaretRightIcon, ChartPieSliceIcon } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import type { CategorySlice } from '../../domain/history'
import { topCategories, totalsByMonth } from '../../domain/ledger'
import { periodOf, selectOperations, STEP, type Scope, type Selection } from '../../domain/period'
import type { Account, Category, Operation } from '../../domain/types'
import { CategoryIcon, iconOf, REST } from '../shared/CategoryIcon'
import { addMonths, periodName, QUARTERS, thisMonth, today } from '../shared/dates'
import { MonthChart } from './MonthChart'
import { MonthSwitch } from './MonthSwitch'
import { accountFilter, categoryFilter, MultiFilter, restFilter } from '../shared/MultiFilter'
import { shortMoney } from '../shared/shortMoney'

/** Столько долей получают свой цвет; остальные сливаются в серую. */
const COLORED = 4

/** Сколько столбиков видно. */
const BARS: Record<Scope, number> = { month: 9, quarter: 6, year: 5 }

const SCOPES = { month: 'Месяц', quarter: 'Квартал', year: 'Год', all: 'Всё', dates: 'Даты' } as const

interface View extends Selection {
  kind: 'expense' | 'income'
  scope: keyof typeof SCOPES
  month: string
  from: string
  to: string
}

/** Выбранное хранится в записи истории: «Назад» из категории возвращает к тем же фильтрам, а новый вход начинается с чистого. */
const savedView = () => (history.state as { breakdown?: View } | null)?.breakdown

/** Из чего сложились расходы или доходы периода: кольцо долей и список категорий. */
export function Breakdown({ operations, accounts, categories, base, onOpenCategory }: {
  operations: Operation[]
  accounts: Account[]
  categories: Category[]
  base: string
  onOpenCategory: (slice: CategorySlice) => void
}) {
  const [view, setView] = useState<View>(() => savedView() ?? {
    kind: 'expense', scope: 'month', month: thisMonth(), from: `${thisMonth()}-01`, to: today(), accounts: null, categories: null,
  })
  const { kind, scope, month } = view
  const change = (next: Partial<View>) => setView({ ...view, ...next })
  useEffect(() => history.replaceState({ ...history.state, breakdown: view }, ''), [view])

  const step = scope === 'all' || scope === 'dates' ? null : scope
  const period = step ? periodOf(month, step) : scope === 'all' ? '' : [view.from, view.to].sort().join('..')
  const own = useMemo(() => selectOperations(operations, view), [operations, view.accounts, view.categories])
  const { top } = topCategories(period, own, Infinity, kind)
  const total = top.reduce((sum, c) => sum + c.amount, 0)
  // Доли — от потраченного; категория, где вернули больше, чем потратили, в кольцо не входит.
  const gross = top.reduce((sum, c) => sum + Math.max(0, c.amount), 0)
  const color = (i: number) => (i < COLORED ? `var(--series-${i + 1})` : 'var(--control)')
  const percent = (amount: number) =>
    (amount / gross).toLocaleString('ru-RU', { style: 'percent', maximumFractionDigits: 0 })
  let offset = 0

  const bars = step && (() => {
    // Столбики заканчиваются нынешним периодом, а если выбран более старый или будущий — им.
    const now = thisMonth()
    const back = (from: string, n: number) => addMonths(from, -n * STEP[step])
    const last = period > periodOf(now, step) || period < periodOf(back(now, BARS[step] - 1), step) ? month : now
    const months = Array.from({ length: BARS[step] }, (_, i) => back(last, BARS[step] - 1 - i))
    const periods = months.map((m) => periodOf(m, step))
    const sums = new Map<string, number>()
    for (const [m, totals] of totalsByMonth(own)) sums.set(periodOf(m, step), (sums.get(periodOf(m, step)) ?? 0) + totals[kind])
    return (
      <MonthChart months={periods} base={base} selected={periods.indexOf(period)} onSelect={(i) => change({ month: months[i] })}
        names={step === 'month' ? undefined : {
          full: periodName, tick: (p) => (step === 'year' ? p : `${QUARTERS[Number(p.at(-1)) - 1]} ’${p.slice(2, 4)}`),
        }}
        series={[{
          name: kind === 'expense' ? 'Расходы' : 'Доходы',
          color: kind === 'expense' ? 'var(--accent)' : 'var(--positive)',
          values: periods.map((p) => sums.get(p) || null),
        }]} />
    )
  })()

  return (
    <>
      <div className="controls">
        <div className="segmented two" role="group" aria-label="Что показывать">
          {(['expense', 'income'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => k !== kind && change({ kind: k, categories: null })}>
              {k === 'expense' ? 'Расходы' : 'Доходы'}
            </button>
          ))}
        </div>
        <div className="segmented periods" role="group" aria-label="Период">
          {(Object.keys(SCOPES) as (keyof typeof SCOPES)[]).map((key) => (
            <button key={key} type="button" aria-pressed={key === scope} onClick={() => change({ scope: key })}>{SCOPES[key]}</button>
          ))}
        </div>
        <div className="filters">
          <MultiFilter title="Счета" all="Все счета" groups={accountFilter(accounts, true)} value={view.accounts}
            onChange={(ids) => change({ accounts: ids })} />
          <MultiFilter title="Категории" all="Все категории" value={view.categories} onChange={(ids) => change({ categories: ids })}
            groups={[{ title: '', items: [restFilter, ...categoryFilter(categories, kind).items] }]} />
        </div>
      </div>
      {step && <MonthSwitch month={month} step={STEP[step]} label={periodName(period)} onChange={(m) => change({ month: m })} />}
      {scope === 'dates' && (
        <div className="filters dates">
          <label>С<input type="date" required value={view.from} onChange={(e) => e.target.value && change({ from: e.target.value })} /></label>
          <label>По<input type="date" required value={view.to} onChange={(e) => e.target.value && change({ to: e.target.value })} /></label>
        </div>
      )}

      {!top.length ? (
        <section className="empty-report">
          <span className="empty-art" aria-hidden="true"><ChartPieSliceIcon weight="duotone" /></span>
          <h2>Пока нет данных</h2>
          <p className="muted">{view.accounts || view.categories ? 'По выбранным счетам и категориям за этот период ничего нет.'
            : `Добавьте ${kind === 'expense' ? 'расходы' : 'доходы'} за этот период — здесь появится разбивка по категориям.`}</p>
          {(view.accounts || view.categories) && (
            <button type="button" className="quiet" onClick={() => change({ accounts: null, categories: null })}>Сбросить фильтры</button>
          )}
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
          <ul className="full shares">
            {top.map((c, i) => {
              const category = categories.find((x) => x.id === c.categoryId)
              return (
                <li key={c.categoryId}>
                  <button type="button" className="account operation"
                    onClick={() => onOpenCategory({ kind, period, categoryId: c.categoryId, accounts: view.accounts })}>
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
