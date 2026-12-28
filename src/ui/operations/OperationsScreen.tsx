import { useMemo, useState } from 'react'
import { filterOperations, flowTotals, type OperationFilter } from '../../domain/history'
import type { Operation } from '../../domain/types'
import { AddButton } from '../shared/AddButton'
import { formatMonth, thisMonth } from '../shared/dates'
import { OperationForm, type FormData } from './OperationForm'
import { newestFirst, OperationDays } from './OperationList'
import { shortMoney } from '../shared/shortMoney'
import { EmptyState } from '../shared/EmptyState'
import { ArrowsLeftRightIcon } from '@phosphor-icons/react'

const KINDS: [OperationFilter['kind'], string][] = [
  ['all', 'Все'], ['expense', 'Расходы'], ['income', 'Доходы'], ['transfer', 'Переводы'],
]
const ALL: OperationFilter = { kind: 'all', accountId: '', month: '' }

export function OperationsScreen({ operations, onAddAccount, ...data }: FormData & { operations: Operation[]; onAddAccount: () => void }) {
  const [editing, setEditing] = useState<Operation | 'new' | null>(null)
  const [filter, setFilter] = useState<OperationFilter>(() => ({ ...ALL, month: thisMonth() }))
  const [query, setQuery] = useState('')
  const { accounts, categories, base } = data

  const needle = query.trim().toLowerCase()
  const ordered = useMemo(() => [...operations].sort(newestFirst), [operations])
  const months = useMemo(() => [...new Set([thisMonth(), ...ordered.map((o) => o.date.slice(0, 7))])].sort().reverse(), [ordered])
  const sorted = useMemo(() => {
    const list = filterOperations(ordered, filter)
    if (!needle) return list
    const names = new Map([...accounts, ...categories].map((x) => [x.id, x.name]))
    return list.filter((o) => [
      o.note, ...o.legs.map((l) => names.get(l.accountId) ?? ''), ...o.parts.map((p) => names.get(p.categoryId) ?? 'Без категории'),
    ].join(' ').toLowerCase().includes(needle))
  }, [ordered, filter, needle, accounts, categories])
  const totals = useMemo(() => flowTotals(sorted), [sorted])

  if (!accounts.some((a) => !a.archived))
    return <EmptyState title="Сначала добавьте счёт" text="Для каждой операции нужно выбрать, откуда пришли или куда ушли деньги."
      action="Перейти к счетам" onAction={onAddAccount} />

  return (
    <div className="operations-layout">
      {operations.length > 0 && <AddButton onClick={() => setEditing('new')} />}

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

      {!sorted.length && (operations.length ? (
        <section className="empty-results">
          <p>{filter.month ? `${formatMonth(filter.month)}: ничего не найдено.` : 'По этим условиям операций нет.'}</p>
          {filter.month
            ? <button type="button" className="quiet" onClick={() => setFilter({ ...filter, month: '' })}>Искать за всё время</button>
            : <button type="button" className="quiet" onClick={() => { setFilter(ALL); setQuery('') }}>Сбросить фильтры</button>}
        </section>
      ) : (
        <EmptyState title="Операций пока нет"
          text="Добавьте первую покупку, поступление или перевод — история и сводка появятся здесь."
          action="Добавить операцию" icon={<ArrowsLeftRightIcon weight="duotone" />} onAction={() => setEditing('new')} />
      ))}
      <OperationDays operations={sorted} accounts={accounts} categories={categories} base={base} onOpen={setEditing} />
      {editing && <OperationForm {...data} operation={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
    </div>
  )
}
