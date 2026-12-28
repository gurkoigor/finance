import { useMemo, useState } from 'react'
import { categoryOperations, type CategorySlice } from '../../domain/history'
import type { Operation } from '../../domain/types'
import { formatMonth } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'
import { OperationForm, type FormData } from './OperationForm'
import { newestFirst, OperationDays } from './OperationList'

const periodName = (period: string) => (!period ? 'За всё время' : period.length === 4 ? `За ${period} год` : formatMonth(period))

/** Операции одной категории за период. */
export function CategoryOperations({ slice, operations, ...data }: FormData & { slice: CategorySlice; operations: Operation[] }) {
  const [editing, setEditing] = useState<Operation | null>(null)
  const { accounts, categories, base } = data
  const { list, total } = useMemo(() => {
    const { operations: own, total } = categoryOperations(operations, slice)
    return { list: own.sort(newestFirst), total }
  }, [operations, slice.kind, slice.period, slice.categoryId])

  return (
    <div className="operations-layout account-detail">
      <section className="hero">
        <p className="total">{shortMoney(total, base)}</p>
        <p>{periodName(slice.period)}</p>
      </section>
      {list.length > 0
        ? <OperationDays operations={list} accounts={accounts} categories={categories} onOpen={setEditing} />
        : <p className="muted">Операций за этот период нет.</p>}

      {editing && <OperationForm {...data} operations={operations} operation={editing} onDone={() => setEditing(null)} />}
    </div>
  )
}
