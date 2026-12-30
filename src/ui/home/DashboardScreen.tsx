import { categoryRows, monthForecast, plannedSum } from '../../domain/budget'
import { ClockCounterClockwiseIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { monthTotals } from '../../domain/ledger'
import type { CategorySlice } from '../../domain/history'
import type { CategoryPlan, MonthPlan, Operation } from '../../domain/types'
import { BalanceCard } from './BalanceCard'
import { CategoryBars } from './CategoryBars'
import { EmptyState } from '../shared/EmptyState'
import { thisMonth } from '../shared/dates'
import { MonthCard } from './MonthCard'
import { OperationForm, type FormData } from '../operations/OperationForm'
import { newestFirst, OperationList } from '../operations/OperationList'

interface Props extends FormData {
  operations: Operation[]
  plans: CategoryPlan[]
  months: MonthPlan[]
  onAddAccount: () => void
  onOpenAccounts: () => void
  onOpenBudgets: () => void
  onOpenCategory: (slice: CategorySlice) => void
}

export function DashboardScreen({ operations, plans, months, onAddAccount, onOpenAccounts, onOpenBudgets, onOpenCategory, ...data }: Props) {
  const [editing, setEditing] = useState<Operation | null>(null)
  const { accounts, categories, base, rates } = data

  const active = accounts.filter((a) => !a.archived)
  if (!active.length)
    return (
      <EmptyState title="Начните с первого счёта"
        text="Добавьте карту, наличные или накопления — и начните видеть общую картину своих денег."
        action="Добавить счёт" onAction={onAddAccount} />
    )

  const month = thisMonth()
  const { expense } = monthTotals(month, operations)
  const rows = categoryRows(month, operations, categories, plans)
  const forecast = monthForecast({
    month, currentMonth: month, rows, operations,
    plan: months.find((m) => m.month === month),
    incomePlanned: plannedSum(month, categories, plans, 'income'),
  })
  const sorted = [...operations].sort(newestFirst)
  const recent = sorted.slice(0, 5)

  return (
    <>
      <BalanceCard accounts={accounts} operations={operations} base={base} rates={rates} featured onOpen={onOpenAccounts} />
      {/* Одна карточка: сколько осталось всего и из чего это складывается. */}
      <section className="card widget month">
        <MonthCard planned={forecast.limit} spent={expense} base={base} onOpen={onOpenBudgets} />
        {(forecast.limit > 0 || forecast.rest.spent > 0) && (
          <CategoryBars rows={rows} rest={forecast.rest} categories={categories} base={base}
            onOpen={(categoryId, also) => onOpenCategory({ kind: 'expense', period: month, categoryId, also })} />
        )}
      </section>
      <section className="card widget recent">
        <h2 className="title"><ClockCounterClockwiseIcon className="glyph" weight="bold" />Последние операции</h2>
        {recent.length === 0 ? (
          <p className="muted">Нажмите «+», чтобы добавить первую операцию.</p>
        ) : (
          <OperationList operations={recent} accounts={accounts} categories={categories} withDate onOpen={setEditing} />
        )}
      </section>

      {editing && <OperationForm {...data} operations={operations} operation={editing} onDone={() => setEditing(null)} />}
    </>
  )
}
