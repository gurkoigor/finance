import { categoryRows, monthForecast, plannedSum } from '../domain/budget'
import { CaretRightIcon, ClockCounterClockwiseIcon, FlagIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { monthTotals } from '../domain/ledger'
import type { ManualRates } from '../domain/rates'
import type { CategoryPlan, MonthPlan, Operation } from '../domain/types'
import { AddButton } from './AddButton'
import { BalanceCard } from './BalanceCard'
import { CategoryRings } from './CategoryRings'
import { GoalList, useGoals } from './Goals'
import { today } from './dates'
import { MonthCard } from './MonthCard'
import { OperationForm, type FormData } from './OperationForm'
import { newestFirst, OperationList } from './OperationList'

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
  const sorted = [...operations].sort(newestFirst)
  const recent = sorted.slice(0, 5)
  const uncategorised = sorted.filter((o) => o.kind !== 'transfer' && o.parts.some((p) => !p.categoryId))

  return (
    <>
      <BalanceCard accounts={accounts} operations={operations} base={base} rates={rates} manual={manual} />
      <MonthCard planned={forecast.limit} spent={expense} base={base} onOpen={onOpenBudgets} />
      {(forecast.limit > 0 || forecast.rest.spent > 0) && (
        <section className="card widget">
          <h2>Категории</h2>
          <CategoryRings rows={rows} rest={forecast.rest} categories={categories} base={base} onOpen={onOpenBudgets} />
        </section>
      )}
      {!!goals?.length && (
        <section className="card widget">
          <div className="head">
            <h2 className="title"><FlagIcon className="glyph" weight="bold" />Цели</h2>
            <button className="quiet" onClick={onOpenGoals}>Открыть</button>
          </div>
          <GoalList goals={goals.slice(0, 3)} accounts={accounts} operations={operations} rates={rates} onOpen={onOpenGoals} />
        </section>
      )}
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
