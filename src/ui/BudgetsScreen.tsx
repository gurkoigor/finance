import { InfinityIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { copyPlan, previousPlanMonth } from '../db/actions'
import { db } from '../db/db'
import { activeRows, categoryRows, monthForecast, monthIncome, plannedSum, savingsHistory } from '../domain/budget'
import type { Category, CategoryPlan, MonthPlan, Operation } from '../domain/types'
import { BudgetForm } from './BudgetForm'
import { BudgetRow } from './BudgetRow'
import { CategoryIcon, iconOf } from './CategoryIcon'
import { shortMoney } from './shortMoney'
import { formatMonth, today } from './dates'
import { MonthSwitch } from './MonthSwitch'

interface Props {
  plans: CategoryPlan[]
  months: MonthPlan[]
  operations: Operation[]
  categories: Category[]
  base: string
}

/** Один бюджет на месяц: сводка, затем категории расходов и доходов строками. */
export function BudgetsScreen({ plans, months, operations, categories, base }: Props) {
  const currentMonth = today().slice(0, 7)
  const [month, setMonth] = useState(currentMonth)
  const [editing, setEditing] = useState(false)
  const plan = months.find((m) => m.month === month)
  const rows = categoryRows(month, operations, categories, plans)
  const incomePlanned = plannedSum(month, categories, plans, 'income')
  const forecast = monthForecast({ month, currentMonth, plan, incomePlanned, rows, operations })

  const received = monthIncome(month, operations)
  const plannedFor = (id: string) => plans.find((p) => p.categoryId === id && p.month === month)?.amount ?? 0
  const incomeIds = categories.filter((c) => c.kind === 'income').map((c) => c.id)
  if (received.get('')) incomeIds.push('')
  const shownIncome = incomeIds.filter((id) => plannedFor(id) || received.get(id))

  const empty = !plan && !forecast.planned && !incomePlanned
  const previous = useLiveQuery(() => previousPlanMonth(db, month), [month])
  const money = (amount: number) => shortMoney(amount, base)
  const history = savingsHistory(currentMonth, operations)
  const saved = history.reduce((sum, h) => sum + h.savings, 0)

  const { limit, actualExpense: spent, actualIncome: income, totalIncome } = forecast
  const left = limit - spent
  // Какая часть месяца прошла: по ней видно, не обгоняют ли траты план.
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
  const passed = month === currentMonth ? Number(today().slice(8)) / days : null
  const tone = !limit ? 'none' : left < 0 ? 'bad' : passed !== null && spent > limit * passed ? 'warn' : 'good'
  const profit = income - spent
  const find = (id: string) => categories.find((c) => c.id === id)

  // Сначала то, что требует внимания: перерасход и почти израсходованное.
  const expenses = activeRows(rows)
    .filter((r) => r.planned || r.spent)
    .sort((a, b) => (b.planned ? b.spent / b.planned : -1) - (a.planned ? a.spent / a.planned : -1))
  const planned = expenses.filter((r) => r.planned)
  const open = () => setEditing(true)

  return (
    <>
      <MonthSwitch month={month} onChange={setMonth} />

      <section className={`card widget summary ${tone}`}>
        <div className="head">
          <p className="muted">{!limit ? 'Потрачено, план не задан' : left < 0 ? 'Сверх плана' : 'Осталось потратить'}</p>
          <button className="quiet" onClick={open}>{empty ? 'Задать план' : 'Изменить'}</button>
        </div>
        <p className="chart-value">{money(limit ? Math.abs(left) : spent)}</p>
        {limit > 0 && (
          <>
            <span className="track big" aria-hidden="true">
              <i style={{ width: `${Math.min(1, spent / limit) * 100}%` }} />
              {passed !== null && <b style={{ left: `${passed * 100}%` }} />}
            </span>
            <p className="pair-line muted">
              <span>Потрачено {money(spent)}</span>
              <span>План {money(limit)}</span>
            </p>
          </>
        )}
        <dl className="legend total-line">
          <div>
            <dt>Доходы</dt>
            <dd>{money(income)}</dd>
            {totalIncome > 0 && <dd className="of muted">из {money(totalIncome)}</dd>}
          </div>
          <div>
            <dt>Прибыль</dt>
            <dd className={profit < 0 ? 'error' : 'plus'}>{profit > 0 && '+'}{money(profit)}</dd>
            {totalIncome > 0 && <dd className="of muted">план {money(totalIncome - limit)}</dd>}
          </div>
        </dl>
      </section>

      {empty && previous && (
        <button className="primary" onClick={() => void copyPlan(db, previous, month)}>
          Скопировать план: {formatMonth(previous)}
        </button>
      )}

      {(expenses.length > 0 || forecast.rest.planned > 0) && (
        <>
          <h2 className="group-title">Расходы</h2>
          <ul className="card budget-list">
            {planned.map((r) => (
              <BudgetRow key={r.categoryId} name={find(r.categoryId)?.name ?? 'Без категории'} base={base}
                icon={<CategoryIcon name={iconOf(find(r.categoryId))} />} actual={r.spent} planned={r.planned} onClick={open} />
            ))}
            {(forecast.rest.planned > 0 || forecast.rest.spent > 0) && (
              <BudgetRow name="Остальное" icon={<InfinityIcon className="glyph" weight="bold" />} base={base}
                actual={forecast.rest.spent} planned={forecast.rest.planned} onClick={open} />
            )}
          </ul>
        </>
      )}

      {shownIncome.length > 0 && (
        <>
          <h2 className="group-title">Доходы</h2>
          <ul className="card budget-list">
            {shownIncome.map((id) => (
              <BudgetRow key={id} name={find(id)?.name ?? 'Без категории'} base={base} income
                icon={<CategoryIcon name={iconOf(find(id))} />} actual={received.get(id) ?? 0} planned={plannedFor(id)} onClick={open} />
            ))}
          </ul>
        </>
      )}

      {history.length > 0 && (
        <>
          <div className="head group-title">
            <h2>Прибыль за прошлые месяцы</h2>
            <strong className={saved < 0 ? 'error' : 'plus'}>{money(saved)}</strong>
          </div>
          <ul className="card history">
            {history.map((h) => (
              <li key={h.month}>
                <span>{formatMonth(h.month)}</span>
                <strong className={h.savings < 0 ? 'error' : undefined}>{money(h.savings)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}

      {editing && (
        <BudgetForm month={month} plans={plans} months={months} operations={operations}
          categories={categories} base={base} onDone={() => setEditing(false)} />
      )}
    </>
  )
}
