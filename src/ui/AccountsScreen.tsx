import { useState } from 'react'
import { accountBalances } from '../domain/ledger'
import { formatAmount } from '../domain/money'
import type { ManualRates } from '../domain/rates'
import type { Account, Operation, RateTable } from '../domain/types'
import { AccountForm } from './AccountForm'
import { BalanceCard } from './BalanceCard'

interface Props {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
  manual: ManualRates
}

export function AccountsScreen({ accounts, operations, base, rates, manual }: Props) {
  const [editing, setEditing] = useState<Account | 'new' | null>(null)

  if (editing)
    return (
      <AccountForm
        account={editing === 'new' ? undefined : editing}
        order={accounts.length ? Math.max(...accounts.map((a) => a.order)) + 1 : 0}
        defaultCurrency={base}
        onDone={() => setEditing(null)}
      />
    )

  const balances = accountBalances(accounts, operations)
  const active = accounts.filter((a) => !a.archived)
  const archived = accounts.filter((a) => a.archived)
  const card = (a: Account) => (
    <li key={a.id}>
      <button className="account" onClick={() => setEditing(a)}>
        <span>{a.name}</span>
        <span className="amounts">
          {a.currencies.map((c) => <span key={c}>{formatAmount(balances.get(a.id)!.get(c)!, c)}</span>)}
        </span>
      </button>
    </li>
  )

  return (
    <>
      <BalanceCard accounts={accounts} operations={operations} base={base} rates={rates} manual={manual} />
      {active.length > 0 && <ul className="card">{active.map(card)}</ul>}
      <button className="primary" onClick={() => setEditing('new')}>Добавить счёт</button>
      {archived.length > 0 && (
        <details>
          <summary className="muted">Архив (не входит в общий баланс)</summary>
          <ul className="card">{archived.map(card)}</ul>
        </details>
      )}
    </>
  )
}
