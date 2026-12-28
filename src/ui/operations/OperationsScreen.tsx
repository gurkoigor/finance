import { useMemo, useState } from 'react'
import { filterOperations, flowTotals, type OperationFilter } from '../../domain/history'
import type { Operation } from '../../domain/types'
import { formatMonth, thisMonth } from '../shared/dates'
import { OperationForm, type FormData } from './OperationForm'
import { newestFirst, OperationDays, PlannedOperations } from './OperationList'
import { shortMoney } from '../shared/shortMoney'
import { EmptyState } from '../shared/EmptyState'
import { ArrowsLeftRightIcon } from '@phosphor-icons/react'
import { REST } from '../shared/CategoryIcon'

const KINDS: [OperationFilter['kind'], string][] = [
  ['all', 'Все'], ['expense', 'Расходы'], ['income', 'Доходы'], ['transfer', 'Переводы'],
]
const ALL: OperationFilter = { kind: 'all', accountId: '', month: '' }

export function OperationsScreen({ operations, planned = [], onAddAccount, onAdd, ...data }: FormData & {
  operations: Operation[]
  onAddAccount: () => void
  onAdd: () => void
}) {
  const [editing, setEditing] = useState<Operation | null>(null)
  const [filter, setFilter] = useState<OperationFilter>(() => ({ ...ALL, month: thisMonth() }))
  const [query, setQuery] = useState('')
  const { accounts, categories, base } = data

  const needle = query.trim().toLowerCase()
  const ordered = useMemo(() => [...operations].sort(newestFirst), [operations])
  const months = useMemo(() => [...new Set([thisMonth(), ...ordered.map((o) => o.date.slice(0, 7))])].sort().reverse(), [ordered])
  const [sorted, waiting] = useMemo(() => {
    // Будущие видны вместе с нынешним месяцем, в прошлых им не место.
    const found = [filterOperations(ordered, filter),
      filter.month && filter.month !== thisMonth() ? [] : filterOperations(planned, { ...filter, month: '' })]
    if (!needle) return found
    const names = new Map([...accounts, ...categories].map((x) => [x.id, x.name]))
    return found.map((list) => list.filter((o) => [
      o.note, names.get(o.property ?? '') ?? '', ...o.legs.map((l) => names.get(l.accountId) ?? ''), ...o.parts.map((p) => names.get(p.categoryId) ?? REST),
    ].join(' ').toLowerCase().includes(needle)))
  }, [ordered, planned, filter, needle, accounts, categories])
  const totals = useMemo(() => flowTotals(sorted), [sorted])

  if (!accounts.some((a) => !a.archived))
    return <EmptyState title="Сначала добавьте счёт" text="Для каждой операции нужно выбрать, откуда пришли или куда ушли деньги."
      action="Перейти к счетам" onAction={onAddAccount} />

  return (
    <div className="operations-layout">
      <section className="operation-controls" aria-label="Поиск и фильтры">
        <input className="operation-search" type="search" aria-label="Поиск операций" placeholder="Описание, категория или счёт"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="segmented kinds" role="group" aria-label="Вид операций">
          {KINDS.map(([kind, label]) => (
            <button key={kind} type="button" aria-pressed={filter.kind === kind} onClick={() => setFilter({ ...filter, kind })}>
              {label}
            </button>
          ))}
        </div>
        <div className="filters">
          <select aria-label="Счёт" value={filter.accountId} onChange={(e) => setFilter({ ...filter, accountId: e.target.value })}>
            <option value="">Все счета</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select aria-label="Месяц" value={filter.month} onChange={(e) => setFilter({ ...filter, month: e.target.value })}>
            <option value="">Всё время</option>
            {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
          </select>
        </div>
      </section>

      {filter.kind !== 'transfer' && sorted.length > 0 && (
        <dl className="card legend totals">
          {filter.kind !== 'expense' && <div><dt>Доходы</dt><dd className="plus">{shortMoney(totals.income, base)}</dd></div>}
          {filter.kind !== 'income' && <div><dt>Расходы</dt><dd>{shortMoney(totals.expense, base)}</dd></div>}
          {filter.kind === 'all' && (
            <div><dt>Итог</dt><dd className={totals.income < totals.expense ? 'error' : undefined}>
              {shortMoney(totals.income - totals.expense, base)}
            </dd></div>
          )}
        </dl>
      )}

      <PlannedOperations operations={waiting} accounts={accounts} categories={categories} onOpen={setEditing} />
      {!sorted.length && !waiting.length && (operations.length ? (
        <section className="empty-results">
          <p>{filter.month ? `${formatMonth(filter.month)}: ничего не найдено.` : 'По этим условиям операций нет.'}</p>
          {filter.month
            ? <button type="button" className="quiet" onClick={() => setFilter({ ...filter, month: '' })}>Искать за всё время</button>
            : <button type="button" className="quiet" onClick={() => { setFilter(ALL); setQuery('') }}>Сбросить фильтры</button>}
        </section>
      ) : (
        <EmptyState title="Операций пока нет"
          text="Добавьте первую покупку, поступление или перевод — история и сводка появятся здесь."
          action="Добавить операцию" icon={<ArrowsLeftRightIcon weight="duotone" />} onAction={onAdd} />
      ))}
      <OperationDays operations={sorted} accounts={accounts} categories={categories} base={base} onOpen={setEditing} />
      {editing && <OperationForm {...data} operations={operations} planned={planned} operation={editing} onDone={() => setEditing(null)} />}
    </div>
  )
}
