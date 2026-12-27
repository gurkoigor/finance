import { CreditCardIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { accountBalances, totalBalance } from '../domain/ledger'
import { shortMoney } from './shortMoney'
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
  const card = (a: Account) => {
    const own = balances.get(a.id)!
    const { total, missing } = totalBalance(new Map([[a.id, own]]), base, rates)
    // Пересчёт в основную валюту нужен только счёту с другой или несколькими валютами.
    const converted = (a.currencies.length > 1 || a.currencies[0] !== base) && !missing.length
    return (
      <li key={a.id}>
        <button className="account operation" onClick={() => setEditing(a)}>
          <span className="tile" aria-hidden="true"><CreditCardIcon className="glyph" weight="fill" /></span>
          <span className="what">
            {a.name}
            <small className="muted">{a.currencies.join(' · ')}</small>
          </span>
          <span className="amounts">
            {a.currencies.map((c) => <span key={c}>{shortMoney(own.get(c)!, c)}</span>)}
            {converted && <small className="muted">≈ {shortMoney(total, base)}</small>}
          </span>
        </button>
      </li>
    )
  }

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
