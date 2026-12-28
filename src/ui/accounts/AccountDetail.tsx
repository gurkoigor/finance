import { useMemo, useState } from 'react'
import { filterOperations } from '../../domain/history'
import { accountBalances, accountTotal, investedIn, paidBalances, profitOf, propertyOperations, propertyTotals, propertyYears } from '../../domain/ledger'
import type { Account, Operation } from '../../domain/types'
import { groupOf, isMoney } from '../../domain/accountGroups'
import { AccountForm } from './AccountForm'
import { BalanceForm } from './BalanceForm'
import { formatDate } from '../shared/dates'
import { OperationForm, type FormData } from '../operations/OperationForm'
import { newestFirst, OperationDays, PlannedOperations } from '../operations/OperationList'
import { shortMoney } from '../shared/shortMoney'

/** Страница счёта: сколько на нём всего, из каких валют это складывается и все его операции. */
export function AccountDetail({ account, operations, planned = [], ...data }: FormData & {
  account: Account
  operations: Operation[]
}) {
  const [editing, setEditing] = useState<Operation | 'account' | 'balance' | null>(null)
  const { accounts, categories, base, rates } = data

  const waiting = useMemo(() => propertyOperations(account.id, planned), [planned, account.id])
  const own = accountBalances([account], operations).get(account.id)!
  const { amount: total, currency, missing, native } = accountTotal(own, base, rates)
  const currencies = [...own.keys()]
  const foreign = currencies.filter((c) => c !== base)
  const property = groupOf(account) === 'property'
  const totals = property ? propertyTotals(account, operations, base, rates) : null
  // Только уплаченное и так видно вверху.
  const cost = totals && (totals.expenses || totals.received) ? totals : null
  const years = property ? propertyYears(account.id, operations) : []
  const put = accountTotal(property ? paidBalances([account], operations).get(account.id)! : investedIn(account, operations), base, rates)
  // Без курса или после закрытия сравнивать нечего.
  const invest = (property || groupOf(account) === 'invest') && !account.archived && !missing.length && !put.missing.length
    ? { put: put.amount, ...profitOf(total, put.amount, property ? 0 : account.tax) } : null
  const list = useMemo(
    () => (property ? propertyOperations(account.id, operations)
      : filterOperations(operations, { kind: 'all', accountId: account.id, month: '' })).sort(newestFirst),
    [operations, account.id, property])

  return (
    <div className="operations-layout account-detail">
      <section className="hero">
        <div className="head">
          <p className="total">{shortMoney(total, currency)}</p>
          <button type="button" className="quiet" onClick={() => setEditing('account')}>Изменить</button>
        </div>
        {missing.length > 0 && <p><strong>{native ? 'Нет курса' : `Без учёта ${missing.join(', ')}: нет курса`}</strong></p>}
        {foreign.length > 0 && !native && rates?.date && <p>По курсу на {formatDate(rates.date)}</p>}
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

      {cost && (
        <ul className="card currencies" aria-label="Во сколько обошлось">
          <li><span>Уплачено</span><span className="amounts">{shortMoney(cost.put, base)}</span></li>
          {cost.expenses !== 0 && <li><span>Расходы</span><span className="amounts">{shortMoney(cost.expenses, base)}</span></li>}
          {cost.expenses !== 0 && <li><span>Всего потрачено</span><span className="amounts">{shortMoney(cost.spent, base)}</span></li>}
          {cost.received !== 0 && <li><span>Получено</span><span className="amounts">{shortMoney(cost.received, base)}</span></li>}
          {cost.sold && (
            <li>
              <span>{cost.result < 0 ? 'Убыток' : 'Прибыль'}</span>
              <span className={`amounts ${cost.result < 0 ? 'error' : 'plus'}`}>{cost.result > 0 && '+'}{shortMoney(cost.result, base)}</span>
            </li>
          )}
        </ul>
      )}

      {/* Один год с одними расходами повторял бы сводку. */}
      {(years.length > 1 || years.some((y) => y.income !== 0)) && (
        <section className="years">
          <h2 className="day"><span className="day-label">По годам<small>Доходы минус расходы, без платежей за покупку</small></span></h2>
          <ul className="card currencies">
            {years.map(({ year, income, expense }) => {
              const net = income - expense
              return (
                <li key={year}>
                  <span>{year}
                    <small className="muted">
                      {[income !== 0 && `доходы ${shortMoney(income, base)}`, expense !== 0 && `расходы ${shortMoney(expense, base)}`].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                  <span className={`amounts ${net < 0 ? 'error' : 'plus'}`}>{net > 0 && '+'}{shortMoney(net, base)}</span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {invest && (invest.profit !== 0 || !property) && (
        <ul className="card currencies" aria-label="Вложения">
          {!cost && <li><span>{property ? 'Уплачено' : 'Вложено'}</span><span className="amounts">{shortMoney(invest.put, base)}</span></li>}
          {invest.profit !== 0 && (
            <li>
              <span>{property ? (invest.profit > 0 ? 'Подорожало' : 'Подешевело') : invest.profit > 0 ? 'Прибыль' : 'Убыток'}</span>
              <span className="amounts">
                <span className={invest.profit > 0 ? 'plus' : 'error'}>{invest.profit > 0 && '+'}{shortMoney(invest.profit, base)}</span>
                {invest.put > 0 && (
                  <small className="muted">
                    {(invest.profit / invest.put).toLocaleString('ru-RU', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })}
                  </small>
                )}
              </span>
            </li>
          )}
          {!property && invest.profit > 0 && !!account.tax && (
            <li>
              <span>Если вывести всё<small className="muted">после налога {String(account.tax).replace('.', ',')} % с прибыли</small></span>
              <span className="amounts">{shortMoney(invest.afterTax, base)}</span>
            </li>
          )}
        </ul>
      )}

      {!account.archived && (
        <button type="button" className="fix-balance" onClick={() => setEditing('balance')}>
          {isMoney(account) ? 'Исправить остаток' : 'Обновить сумму'}
        </button>
      )}

      <PlannedOperations operations={waiting} accounts={accounts} categories={categories} within={account.id} onOpen={setEditing} />
      {list.length > 0
        ? <OperationDays operations={list} accounts={accounts} categories={categories} within={account.id} onOpen={setEditing} />
        : !waiting.length && <p className="muted">Операций по этому счёту пока нет.</p>}

      {editing === 'account' && <AccountForm account={account} operations={operations} order={account.order} defaultCurrency={base} onDone={() => setEditing(null)} />}
      {editing === 'balance' && <BalanceForm account={account} operations={operations} planned={waiting.filter((o) => o.legs.some((l) => l.accountId === account.id))} base={base} rates={rates} onDone={() => setEditing(null)} />}
      {editing && editing !== 'account' && editing !== 'balance' && <OperationForm {...data} operations={operations} planned={planned} operation={editing} onDone={() => setEditing(null)} />}
    </div>
  )
}
