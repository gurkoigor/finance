import { CaretRightIcon, CreditCardIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { accountBalances, accountTotal } from '../../domain/ledger'
import { shortMoney } from '../shared/shortMoney'
import type { ManualRates } from '../../domain/rates'
import type { Account, Operation, RateTable } from '../../domain/types'
import { AccountForm } from './AccountForm'
import { BalanceCard } from '../home/BalanceCard'
import { EmptyState } from '../shared/EmptyState'
import { GoalsSection } from './Goals'

interface Props {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
  manual: ManualRates
  onOpen: (accountId: string) => void
}

export function AccountsScreen({ accounts, operations, base, rates, manual, onOpen }: Props) {
  const [adding, setAdding] = useState(false)

  const balances = accountBalances(accounts, operations)
  const active = accounts.filter((a) => !a.archived)
  const archived = accounts.filter((a) => a.archived)
  const card = (a: Account) => {
    const { amount, currency, missing, native } = accountTotal(balances.get(a.id)!, base, rates)
    return (
      <li key={a.id}>
        <button className="account operation" onClick={() => onOpen(a.id)}>
          <span className="tile" aria-hidden="true"><CreditCardIcon className="glyph" weight="fill" /></span>
          <span className="what">{a.name}</span>
          <span className="amounts">
            {shortMoney(amount, currency)}
            {missing.length > 0 && <small className="muted">{native ? 'нет курса' : `без ${missing.join(', ')}`}</small>}
          </span>
          <CaretRightIcon className="glyph caret" aria-hidden="true" />
        </button>
      </li>
    )
  }

  return (
    <div className="accounts-layout">
      {active.length > 0 ? (
        <BalanceCard accounts={accounts} operations={operations} base={base} rates={rates} manual={manual} />
      ) : (
        <EmptyState title="Счетов пока нет" text="Добавьте первый счёт, чтобы записывать операции и видеть общий баланс."
          action="Добавить счёт" onAction={() => setAdding(true)} />
      )}
      {active.length > 0 && (
        <section className="goals-section accounts-section">
          <div className="head">
            <h2>Счета</h2>
            <button className="quiet" onClick={() => setAdding(true)}>Добавить</button>
          </div>
          <ul className="card accounts-list">{active.map(card)}</ul>
        </section>
      )}
      {accounts.length > 0 && <GoalsSection accounts={accounts} operations={operations} base={base} rates={rates} />}
      {archived.length > 0 && (
        <details>
          <summary className="muted">Архив (не входит в общий баланс)</summary>
          <ul className="card accounts-list">{archived.map(card)}</ul>
        </details>
      )}
      {adding && (
        <AccountForm order={Math.max(-1, ...accounts.map((a) => a.order)) + 1} defaultCurrency={base} onDone={() => setAdding(false)} />
      )}
    </div>
  )
}
