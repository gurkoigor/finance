import { useState } from 'react'
import type { Operation } from '../domain/types'
import { AddButton } from './AddButton'
import { formatDate } from './dates'
import { OperationForm, type FormData } from './OperationForm'
import { newestFirst, OperationList } from './OperationList'

export function OperationsScreen({ operations, ...data }: FormData & { operations: Operation[] }) {
  const [editing, setEditing] = useState<Operation | 'new' | null>(null)
  const { accounts, categories } = data

  if (editing)
    return (
      <OperationForm {...data} operation={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
    )

  if (!accounts.some((a) => !a.archived))
    return <p className="muted">Сначала добавьте счёт на вкладке «Счета».</p>

  const sorted = [...operations].sort(newestFirst)
  const days = [...new Set(sorted.map((o) => o.date))]

  return (
    <>
      <AddButton onClick={() => setEditing('new')} />
      {!operations.length && <p className="muted">Операций пока нет.</p>}
      {days.map((day) => (
        <section key={day}>
          <h2 className="day">{formatDate(day)}</h2>
          <OperationList operations={sorted.filter((o) => o.date === day)} accounts={accounts}
            categories={categories} onOpen={setEditing} />
        </section>
      ))}
    </>
  )
}
