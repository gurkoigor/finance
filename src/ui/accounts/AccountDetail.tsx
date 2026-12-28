import { useMemo, useState } from 'react'
import { filterOperations } from '../../domain/history'
import { accountBalances, accountTotal } from '../../domain/ledger'
import type { ManualRates } from '../../domain/rates'
import type { Account, Operation } from '../../domain/types'
import { isMoney } from '../../domain/accountGroups'
import { AccountForm } from './AccountForm'
import { BalanceForm } from './BalanceForm'
import { formatDate } from '../shared/dates'
import { OperationForm, type FormData } from '../operations/OperationForm'
import { newestFirst, OperationDays } from '../operations/OperationList'
import { shortMoney } from '../shared/shortMoney'

/** Страница счёта: сколько на нём всего, из каких валют это складывается и все его операции. */
export function AccountDetail({ account, operations, manual, ...data }: FormData & {
  account: Account
  operations: Operation[]
  manual: ManualRates
}) {
  const [editing, setEditing] = useState<Operation | 'account' | 'balance' | null>(null)
  const { accounts, categories, base, rates } = data

  const own = accountBalances([account], operations).get(account.id)!
  const { amount: total, currency, missing, native } = accountTotal(own, base, rates)
  const currencies = [...own.keys()]
  const foreign = currencies.filter((c) => c !== base)
  const byHand = foreign.length > 0 ? currencies.concat(base).filter((c, i, all) => manual[c] && all.indexOf(c) === i) : []
  const list = useMemo(
    () => filterOperations(operations, { kind: 'all', accountId: account.id, month: '' }).sort(newestFirst),
    [operations, account.id])

  return (
    <div className="operations-layout account-detail">
      <section className="hero">
        <div className="head">
          <p className="total">{shortMoney(total, currency)}</p>
          <button type="button" className="quiet" onClick={() => setEditing('account')}>Изменить</button>
        </div>
        {missing.length > 0 && <p><strong>{native ? 'Нет курса' : `Без учёта ${missing.join(', ')}: нет курса`}</strong></p>}
        {foreign.length > 0 && !native && rates?.date && <p>По курсу на {formatDate(rates.date)}</p>}
        {byHand.length > 0 && <p>Вручную: {byHand.join(', ')}</p>}
      </section>

      {foreign.length > 0 && !native && (
        <ul className="card currencies" aria-label="Валюты счёта">
          {currencies.map((c) => {
            const amount = own.get(c)!
            const inBase = accountTotal(new Map([[c, amount]]), base, rates)
            return (
              <li key={c}>
                <span>{c}</span>
                <span className="amounts">
                  {shortMoney(amount, c)}
                  {c !== base && (
                    <small className="muted">{inBase.native ? 'нет курса' : `≈ ${shortMoney(inBase.amount, base)}`}</small>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {!account.archived && (
        <button type="button" className="fix-balance" onClick={() => setEditing('balance')}>
          {isMoney(account) ? 'Исправить остаток' : 'Обновить сумму'}
        </button>
      )}

      {list.length > 0
        ? <OperationDays operations={list} accounts={accounts} categories={categories} within={account.id} onOpen={setEditing} />
        : <p className="muted">Операций по этому счёту пока нет.</p>}

      {editing === 'account' && <AccountForm account={account} operations={operations} order={account.order} defaultCurrency={base} onDone={() => setEditing(null)} />}
      {editing === 'balance' && <BalanceForm account={account} operations={operations} base={base} rates={rates} onDone={() => setEditing(null)} />}
      {editing && editing !== 'account' && editing !== 'balance' && <OperationForm {...data} operations={operations} operation={editing} onDone={() => setEditing(null)} />}
    </div>
  )
}
