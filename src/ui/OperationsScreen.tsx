import { useState } from 'react'
import { filterOperations, flowTotals, type OperationFilter } from '../domain/history'
import type { Operation } from '../domain/types'
import { AddButton } from './AddButton'
import { dayTitle, formatMonth } from './dates'
import { OperationForm, type FormData } from './OperationForm'
import { newestFirst, OperationList } from './OperationList'
import { shortMoney } from './shortMoney'

const KINDS: [OperationFilter['kind'], string][] = [
  ['all', 'Все'], ['expense', 'Расходы'], ['income', 'Доходы'], ['transfer', 'Переводы'],
]
const ALL: OperationFilter = { kind: 'all', accountId: '', month: '' }

export function OperationsScreen({ operations, ...data }: FormData & { operations: Operation[] }) {
  const [editing, setEditing] = useState<Operation | 'new' | null>(null)
  const [filter, setFilter] = useState<OperationFilter>(ALL)
  const { accounts, categories, base } = data

  if (editing)
    return (
      <OperationForm {...data} operation={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
    )

  if (!accounts.some((a) => !a.archived))
    return <p className="muted">Сначала добавьте счёт на вкладке «Счета».</p>

  const sorted = filterOperations(operations, filter).sort(newestFirst)
  const days = [...new Set(sorted.map((o) => o.date))]
  const months = [...new Set(operations.map((o) => o.date.slice(0, 7)))].sort().reverse()
  const totals = flowTotals(sorted)
  const filtered = filter.kind !== 'all' || !!filter.accountId || !!filter.month

  return (
    <>
      <AddButton onClick={() => setEditing('new')} />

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

      {!sorted.length && <p className="muted">{filtered ? 'По этому фильтру операций нет.' : 'Операций пока нет.'}</p>}
      {filtered && <button type="button" className="edit-link" onClick={() => setFilter(ALL)}>Сбросить фильтр</button>}
      {days.map((day) => {
        const list = sorted.filter((o) => o.date === day)
        const { income, expense } = flowTotals(list)
        const net = income - expense
        return (
          <section key={day}>
            <h2 className="day">
              <span>{dayTitle(day)}</span>
              {net !== 0 && <span>{net > 0 && '+'}{shortMoney(net, base)}</span>}
            </h2>
            <OperationList operations={list} accounts={accounts} categories={categories} onOpen={setEditing} />
          </section>
        )
      })}
    </>
  )
}
