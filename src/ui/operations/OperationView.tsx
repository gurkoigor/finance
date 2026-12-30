import { XIcon } from '@phosphor-icons/react'
import type { Operation } from '../../domain/types'
import { isRefund } from '../../domain/ledger'
import { REST } from '../shared/CategoryIcon'
import { dayTitle } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'
import { useSheet } from '../shared/useSheet'
import type { FormData } from './OperationForm'

const TITLES = { expense: 'Расход', income: 'Доход', transfer: 'Перевод', fix: 'Корректировка' }

/** Операция на телефоне для просмотра: те же сведения, что в форме, но изменить ничего нельзя. */
export function OperationView({ operation: op, fee, accounts, categories, onDone }: Pick<FormData, 'accounts' | 'categories'> & {
  operation: Operation
  /** Комиссия этого перевода. */
  fee?: Operation
  onDone: () => void
}) {
  const title = isRefund(op) ? 'Возврат' : TITLES[op.kind]
  const sheet = useSheet(onDone, title)
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? '—'
  const sum = (amount: number, currency: string) => shortMoney(Math.abs(amount), currency)
  const [first, second] = op.legs
  const rows: [string, string][] = [
    ['Дата', dayTitle(op.date)],
    ...(second
      ? [['Откуда', accountName(first.accountId)], ['Куда', accountName(second.accountId)]] as [string, string][]
      : [['Счёт', accountName(first.accountId)]] as [string, string][]),
    ...(second && second.currency !== first.currency ? [['Зачислено', sum(second.amount, second.currency)]] as [string, string][] : []),
    ...(op.original ? [['В чеке', sum(op.original.amount, op.original.currency)]] as [string, string][] : []),
    ...(fee ? [['Комиссия', sum(fee.legs[0].amount, fee.legs[0].currency)]] as [string, string][] : []),
    ...(op.property ? [['Имущество', accountName(op.property)]] as [string, string][] : []),
  ]
  return (
    <form {...sheet} className="entry operation-view" onSubmit={(e) => e.preventDefault()}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={onDone}><XIcon className="glyph" /></button>
        <strong>{title}</strong>
      </header>
      <div className="entry-body goal-fields">
        <p className="total">{sum(first.amount, first.currency)}</p>
        <dl className="card">
          {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
          {op.parts.map((p, i) => (
            <div key={i}>
              <dt>{categories.find((c) => c.id === p.categoryId)?.name ?? REST}</dt>
              <dd>{sum(p.amount, first.currency)}</dd>
            </div>
          ))}
        </dl>
        {op.note && <p className="muted">{op.note}</p>}
      </div>
    </form>
  )
}
