import { InfinityIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useViewer } from '../shared/viewer'
import { copyPlan, previousPlanMonth } from '../../db/actions'
import { db } from '../../db/db'
import { activeRows, categoryRows, monthForecast, monthIncome, plannedSum } from '../../domain/budget'
import type { CategorySlice } from '../../domain/history'
import type { Category, CategoryPlan, Month, MonthPlan, Operation } from '../../domain/types'
import { BudgetForm } from './BudgetForm'
import { BudgetRow } from './BudgetRow'
import { CategoryIcon, iconOf, REST } from '../shared/CategoryIcon'
import { shortMoney } from '../shared/shortMoney'
import { formatMonth, monthPassed, thisMonth } from '../shared/dates'
import { MonthSwitch } from './MonthSwitch'

interface Props {
  plans: CategoryPlan[]
  months: MonthPlan[]
  operations: Operation[]
  categories: Category[]
  base: string
  onOpenCategory: (slice: CategorySlice) => void
}

/** Месяц хранится в записи истории: «Назад» из операций возвращает к нему же. */
const savedMonth = () => (history.state as { budgetMonth?: Month } | null)?.budgetMonth

/** Один бюджет на месяц: сводка, затем категории расходов и доходов строками. */
export function BudgetsScreen({ plans, months, operations, categories, base, onOpenCategory }: Props) {
  const currentMonth = thisMonth()
  const [month, setMonth] = useState(() => savedMonth() ?? currentMonth)
  useEffect(() => history.replaceState({ ...history.state, budgetMonth: month }, ''), [month])
  const [editing, setEditing] = useState(false)
  const viewer = useViewer()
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

  const { limit, actualExpense: spent, actualIncome: income, totalIncome } = forecast
  const left = limit - spent
  // Какая часть месяца прошла: по ней видно, не обгоняют ли траты план.
  const passed = month === currentMonth ? monthPassed() : null
  const tone = !limit ? 'none' : left < 0 ? 'bad' : passed !== null && spent > limit * passed ? 'warn' : 'good'
  const profit = income - spent
  const find = (id: string) => categories.find((c) => c.id === id)

  // Сначала то, что требует внимания: перерасход и почти израсходованное.
  const expenses = activeRows(rows)
    .filter((r) => r.planned || r.spent)
    .sort((a, b) => (b.planned ? b.spent / b.planned : -1) - (a.planned ? a.spent / a.planned : -1))
  const planned = expenses.filter((r) => r.planned)
  // «Прочее» — всё, что потрачено вне плана, в том числе в категориях без него.
  const unplanned = expenses.filter((r) => !r.planned && r.categoryId).map((r) => r.categoryId)
  const show = (kind: CategorySlice['kind'], categoryId: string, also?: string[]) =>
    onOpenCategory({ kind, period: month, categoryId, also })

  return (
    <>
      <MonthSwitch month={month} onChange={setMonth} />

      <section className={`card widget summary ${tone}`}>
        <div className="head">
          <p className="muted">{!limit ? 'Потрачено, план не задан' : left < 0 ? 'Сверх плана' : 'Осталось потратить'}</p>
          {!viewer && <button className="quiet" onClick={() => setEditing(true)}>{empty ? 'Задать план' : 'Изменить'}</button>}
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
            <dt>Итог</dt>
            <dd className={profit < 0 ? 'error' : 'plus'}>{profit > 0 && '+'}{money(profit)}</dd>
            {totalIncome > 0 && <dd className="of muted">план {money(totalIncome - limit)}</dd>}
          </div>
        </dl>
      </section>

      {empty && previous && !viewer && (
        <button className="primary" onClick={() => void copyPlan(db, previous, month)}>
          Скопировать план: {formatMonth(previous)}
        </button>
      )}

      {(expenses.length > 0 || forecast.rest.planned > 0) && (
        <>
          <h2 className="group-title">Расходы</h2>
          <ul className="full budget-list">
            {planned.map((r) => (
              <BudgetRow key={r.categoryId} name={find(r.categoryId)?.name ?? REST} base={base}
                icon={<CategoryIcon name={iconOf(find(r.categoryId))} />} actual={r.spent} planned={r.planned}
                onClick={() => show('expense', r.categoryId)} />
            ))}
            {(forecast.rest.planned > 0 || forecast.rest.spent > 0) && (
              <BudgetRow name={REST} icon={<InfinityIcon className="glyph" weight="bold" />} base={base}
                actual={forecast.rest.spent} planned={forecast.rest.planned} onClick={() => show('expense', '', unplanned)} />
            )}
          </ul>
        </>
      )}

      {shownIncome.length > 0 && (
        <>
          <h2 className="group-title">Доходы</h2>
          <ul className="full budget-list">
            {shownIncome.map((id) => (
              <BudgetRow key={id} name={find(id)?.name ?? REST} base={base} income
                icon={<CategoryIcon name={iconOf(find(id))} />} actual={received.get(id) ?? 0} planned={plannedFor(id)}
                onClick={() => show('income', id)} />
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
