import { categoryRows, monthForecast, plannedSum } from '../../domain/budget'
import { CaretRightIcon, ClockCounterClockwiseIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { monthTotals } from '../../domain/ledger'
import type { ManualRates } from '../../domain/rates'
import type { CategoryPlan, MonthPlan, Operation } from '../../domain/types'
import { AddButton } from '../shared/AddButton'
import { BalanceCard } from './BalanceCard'
import { CategoryRings } from './CategoryRings'
import { EmptyState } from '../shared/EmptyState'
import { thisMonth } from '../shared/dates'
import { MonthCard } from './MonthCard'
import { OperationForm, type FormData } from '../operations/OperationForm'
import { newestFirst, OperationList } from '../operations/OperationList'

interface Props extends FormData {
  operations: Operation[]
  plans: CategoryPlan[]
  months: MonthPlan[]
  manual: ManualRates
  onAddAccount: () => void
  onOpenBudgets: () => void
  onSortOut: () => void
}

export function DashboardScreen({ operations, plans, months, manual, onAddAccount, onOpenBudgets, onSortOut, ...data }: Props) {
  const [editing, setEditing] = useState<Operation | 'new' | null>(null)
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
  const uncategorised = sorted.filter((o) => o.kind !== 'transfer' && o.parts.some((p) => !p.categoryId))

  return (
    <>
      <BalanceCard accounts={accounts} operations={operations} base={base} rates={rates} manual={manual} featured />
      <MonthCard planned={forecast.limit} spent={expense} base={base} onOpen={onOpenBudgets} />
      {(forecast.limit > 0 || forecast.rest.spent > 0) && (
        <section className="card widget">
          <h2>Категории</h2>
          <CategoryRings rows={rows} rest={forecast.rest} categories={categories} base={base} onOpen={onOpenBudgets} />
        </section>
      )}
      <section className="card widget recent">
        <h2 className="title"><ClockCounterClockwiseIcon className="glyph" weight="bold" />Последние операции</h2>
        {uncategorised.length > 0 && (
          <button className="banner" onClick={onSortOut}>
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
      {editing && <OperationForm {...data} operation={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
    </>
  )
}
