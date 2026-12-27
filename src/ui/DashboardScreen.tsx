import { categoryRows, monthForecast, overspent, plannedSum } from '../domain/budget'
import { CaretRightIcon, ClockCounterClockwiseIcon, FlagIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { monthTotals, topCategories } from '../domain/ledger'
import type { ManualRates } from '../domain/rates'
import type { CategoryPlan, MonthPlan, Operation } from '../domain/types'
import { AddButton } from './AddButton'
import { BalanceCard } from './BalanceCard'
import { ExpenseBars } from './ExpenseBars'
import { GoalList, useGoals } from './Goals'
import { formatMonth, today } from './dates'
import { MonthBudget } from './MonthBudget'
import { OperationForm, type FormData } from './OperationForm'
import { newestFirst, OperationList } from './OperationList'
import { TopCategories } from './TopCategories'
import { Trends } from './Trends'

interface Props extends FormData {
  operations: Operation[]
  plans: CategoryPlan[]
  months: MonthPlan[]
  manual: ManualRates
  onAddAccount: () => void
  onOpenBudgets: () => void
  onOpenGoals: () => void
}

export function DashboardScreen({ operations, plans, months, manual, onAddAccount, onOpenBudgets, onOpenGoals, ...data }: Props) {
  const [editing, setEditing] = useState<Operation | 'new' | null>(null)
  const goals = useGoals()
  const { accounts, categories, base, rates } = data

  if (editing)
    return (
      <OperationForm {...data} operation={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
    )

  const active = accounts.filter((a) => !a.archived)
  if (!active.length)
    return (
      <>
        <p className="muted">Чтобы начать, добавьте первый счёт.</p>
        <button className="primary" onClick={onAddAccount}>Перейти к счетам</button>
      </>
    )

  const month = today().slice(0, 7)
  const { expense } = monthTotals(month, operations)
  const rows = categoryRows(month, operations, categories, plans)
  const forecast = monthForecast({
    month, currentMonth: month, rows, operations,
    plan: months.find((m) => m.month === month),
    incomePlanned: plannedSum(month, categories, plans, 'income'),
  })
  const over = rows.filter((r) => r.planned && overspent(r) > 0)
    .map((r) => categories.find((c) => c.id === r.categoryId)?.name ?? 'Без категории')
  if (forecast.rest.spent > forecast.rest.planned) over.push('всё остальное')
  const sorted = [...operations].sort(newestFirst)
  const recent = sorted.slice(0, 5)
  const uncategorised = sorted.filter((o) => o.kind !== 'transfer' && o.parts.some((p) => !p.categoryId))

  return (
    <>
      <BalanceCard accounts={accounts} operations={operations} base={base} rates={rates} manual={manual} />
      <MonthBudget profit={{ actual: forecast.actualIncome - forecast.actualExpense, planned: forecast.totalIncome - forecast.limit }} planned={forecast.limit} spent={expense} base={base} overspentNames={over} onOpen={onOpenBudgets} />
      {!!goals?.length && (
        <section className="card widget">
          <div className="head">
            <h2 className="title"><FlagIcon className="glyph" weight="bold" />Цели</h2>
            <button className="quiet" onClick={onOpenGoals}>Открыть</button>
          </div>
          <GoalList goals={goals.slice(0, 3)} accounts={accounts} operations={operations} rates={rates} onOpen={onOpenGoals} />
        </section>
      )}
      <Trends accounts={accounts} operations={operations} base={base} rates={rates} manual={manual} />
      <section className="card widget">
        <h2>По категориям, {formatMonth(month).split(' ')[0].toLowerCase()}</h2>
        {!forecast.limit && !forecast.rest.spent && <p className="muted">Задайте план в бюджете.</p>}
        <ExpenseBars rows={rows} rest={forecast.rest} categories={categories} base={base} month={month} />
      </section>
      <TopCategories title={`Топ расходов, ${formatMonth(month).split(' ')[0].toLowerCase()}`}
        {...topCategories(month, operations)} categories={categories} base={base} />

      <section className="card widget recent">
        <h2 className="title"><ClockCounterClockwiseIcon className="glyph" weight="bold" />Последние операции</h2>
        {uncategorised.length > 0 && (
          <button className="banner" onClick={() => setEditing(uncategorised[0])}>
            <span>Разобрать без категории: {uncategorised.length}</span>
            <CaretRightIcon className="glyph" weight="bold" />
          </button>
        )}
        {recent.length === 0 ? (
          <p className="muted">Нажмите «+», чтобы добавить первую операцию.</p>
        ) : (
          <OperationList operations={recent} accounts={accounts} categories={categories} withDate onOpen={setEditing} />
        )}
      </section>

      <AddButton onClick={() => setEditing('new')} />
    </>
  )
}
