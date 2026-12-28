import { useMemo, useState } from 'react'
import { categoryOperations, type CategorySlice } from '../../domain/history'
import { db } from '../../db/db'
import type { Operation } from '../../domain/types'
import { CategoryPicker } from '../shared/CategoryPicker'
import { formatMonth } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'
import { OperationForm, type FormData } from './OperationForm'
import { newestFirst, OperationDays } from './OperationList'

const periodName = (period: string) => (!period ? 'За всё время' : period.length === 4 ? `За ${period} год` : formatMonth(period))

/**
 * Операции одной категории за период. Для «Без категории» нажатие сразу предлагает выбрать категорию:
 * операция уходит из списка, и можно разбирать следующую.
 */
export function CategoryOperations({ slice, operations, ...data }: FormData & { slice: CategorySlice; operations: Operation[] }) {
  const [editing, setEditing] = useState<Operation | null>(null)
  const [error, setError] = useState('')
  const { accounts, categories, base } = data
  const { list, total } = useMemo(() => {
    const { operations: own, total } = categoryOperations(operations, slice)
    return { list: own.sort(newestFirst), total }
  }, [operations, slice.kind, slice.period, slice.categoryId])
  const sorting = !slice.categoryId
  // У разбитой операции несколько категорий — их выбирают в самой форме.
  const quick = sorting && editing && editing.kind !== 'transfer' && editing.parts.length === 1 ? editing : null

  const assign = async (op: Operation, categoryId: string) => {
    setEditing(null)
    if (!categoryId) return
    try {
      await db.saveOperation({ ...op, parts: [{ ...op.parts[0], categoryId }] })
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="operations-layout account-detail">
      <section className="hero">
        <p className="total">{slice.kind === 'all' ? list.length : shortMoney(total, base)}</p>
        <p>{slice.kind === 'all' ? 'осталось разобрать' : periodName(slice.period)}</p>
        {sorting && list.length > 0 && <p>Нажмите на операцию и выберите категорию</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      {list.length > 0
        ? <OperationDays operations={list} accounts={accounts} categories={categories} onOpen={setEditing} />
        : <p className="muted">{sorting ? 'Всё разобрано.' : 'Операций за этот период нет.'}</p>}

      {quick && quick.kind !== 'transfer' && (
        <CategoryPicker categories={categories} kind={quick.kind} value="" withNone={false}
          title={[shortMoney(quick.legs[0].amount, quick.legs[0].currency), quick.note || accounts.find((a) => a.id === quick.legs[0].accountId)?.name]
            .filter(Boolean).join(' · ')}
          onPick={(id) => void assign(quick, id)} onClose={() => setEditing(null)} />
      )}
      {editing && !quick && <OperationForm {...data} operations={operations} operation={editing} onDone={() => setEditing(null)} />}
    </div>
  )
}
