import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useState } from 'react'
import { copyPlan, previousPlanMonth } from '../db/actions'
import { db } from '../db/db'
import { categoryRows, monthForecast, monthIncome, plannedSum, savingsHistory } from '../domain/budget'
import { formatAmount } from '../domain/money'
import type { Category, CategoryPlan, MonthPlan, Operation } from '../domain/types'
import { BudgetForm } from './BudgetForm'
import { CategoryIcon, iconOf } from './CategoryIcon'
import { ExpenseBars } from './ExpenseBars'
import { PlanBar } from './PlanBar'
import { shortMoney } from './shortMoney'
import { addMonths, formatMonth, today } from './dates'

interface Props {
  plans: CategoryPlan[]
  months: MonthPlan[]
  operations: Operation[]
  categories: Category[]
  base: string
}

/** Один бюджет на месяц: общие суммы, затем планы по категориям расходов и доходов. */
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
  const money = (amount: number) => formatAmount(amount, base).replace(',00', '')
  const profit = forecast.actualIncome - forecast.actualExpense
  const history = savingsHistory(currentMonth, operations)
  const saved = history.reduce((sum, h) => sum + h.savings, 0)

  return (
    <>
      <div className="row month">
        <button aria-label="Предыдущий месяц" onClick={() => setMonth(addMonths(month, -1))}>
          <CaretLeftIcon className="glyph" weight="bold" />
        </button>
        <strong>{formatMonth(month)}</strong>
        <button aria-label="Следующий месяц" onClick={() => setMonth(addMonths(month, 1))}>
          <CaretRightIcon className="glyph" weight="bold" />
        </button>
      </div>

      <button className="edit-link" onClick={() => setEditing(true)}>Редактировать</button>

      {empty && previous && (
        <button className="primary" onClick={() => void copyPlan(db, previous, month)}>
          Скопировать план: {formatMonth(previous)}
        </button>
      )}

      <section className="card budget">
        <h2>Общий бюджет</h2>
        <PlanBar name="Все доходы" actual={forecast.actualIncome} planned={forecast.totalIncome}
          base={base} month={month} income />
        <PlanBar name="Все расходы" actual={forecast.actualExpense} planned={forecast.limit} base={base} month={month} />
        <div className="line total-line">
          <span>Прибыль</span>
          <strong className="fact-plan">
            {profit > 0 && '+'}{shortMoney(profit, base)}
            <span className="muted"> / {shortMoney(forecast.totalIncome - forecast.limit, base)}</span>
          </strong>
        </div>
      </section>

      <section className="card budget">
        <h2>Расходы</h2>
        <ExpenseBars rows={rows} rest={forecast.rest} categories={categories} base={base} month={month} />
      </section>

      {shownIncome.length > 0 && (
        <section className="card budget">
          <h2>Доходы</h2>
          {shownIncome.map((id) => {
            const category = categories.find((c) => c.id === id)
            return (
              <PlanBar key={id} name={category?.name ?? 'Без категории'} icon={<CategoryIcon name={iconOf(category)} />}
                actual={received.get(id) ?? 0} planned={plannedFor(id)} base={base} month={month} income />
            )
          })}
        </section>
      )}

      {history.length > 0 && (
        <section className="card budget">
          <div className="head">
            <h2>Прибыль за прошлые месяцы</h2>
            <strong className={saved < 0 ? 'error' : undefined}>{money(saved)}</strong>
          </div>
          <dl>
            {history.map((h) => (
              <Fragment key={h.month}>
                <dt>{formatMonth(h.month)}</dt>
                <dd className={h.savings < 0 ? 'error' : undefined}>{money(h.savings)}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      )}

      {editing && (
        <BudgetForm month={month} plans={plans} months={months} operations={operations}
          categories={categories} base={base} onDone={() => setEditing(false)} />
      )}
    </>
  )
}
