import { CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { groupOf, inBalance, isDebt, isMoney } from '../../domain/accountGroups'
import { accountBalances, accountTotal, mainBalances, totalBalance } from '../../domain/ledger'
import { shortMoney } from '../shared/shortMoney'
import type { Account, Operation, RateTable } from '../../domain/types'
import { AccountForm } from './AccountForm'
import { BalanceCard } from '../home/BalanceCard'
import { EmptyState } from '../shared/EmptyState'
import { GoalsSection } from './Goals'
import { GroupIcon, GROUPS } from './groups'

const CLOSED_KEY = 'closedAccountGroups'

interface Props {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
  onOpen: (accountId: string) => void
}

export function AccountsScreen({ accounts, operations, base, rates, onOpen }: Props) {
  const [adding, setAdding] = useState(false)
  /** Свёрнутые группы запоминаются на этом устройстве. */
  const [closed, setClosed] = useState<string[]>(() => (localStorage.getItem(CLOSED_KEY) ?? '').split(',').filter(Boolean))
  const toggle = (group: string) => {
    const next = closed.includes(group) ? closed.filter((g) => g !== group) : [...closed, group]
    localStorage.setItem(CLOSED_KEY, next.join(','))
    setClosed(next)
  }

  const balances = mainBalances(accounts, operations)
  const worth = accountBalances(accounts, operations)
  const active = accounts.filter((a) => !a.archived)
  const archived = accounts.filter((a) => a.archived)
  const card = (a: Account) => {
    const { amount, currency, missing, native } = accountTotal(balances.get(a.id)!, base, rates)
    const now = accountTotal(worth.get(a.id)!, base, rates).amount
    return (
      <li key={a.id}>
        <button className="account operation" onClick={() => onOpen(a.id)}>
          <span className="tile" aria-hidden="true"><GroupIcon group={groupOf(a)} /></span>
          <span className="what">
            {a.name}
            {!a.archived && inBalance(a) !== isMoney(a) && (
              <small className="muted">{inBalance(a) ? 'в общем балансе' : 'не в общем балансе'}</small>
            )}
          </span>
          <span className="amounts">
            {shortMoney(amount, currency)}
            {!a.archived && now !== amount && <small className="muted">сейчас {shortMoney(now, currency)}</small>}
            {missing.length > 0 && <small className="muted">{native ? 'нет курса' : `без ${missing.join(', ')}`}</small>}
          </span>
          <CaretRightIcon className="glyph caret" aria-hidden="true" />
        </button>
      </li>
    )
  }

  // Карты и наличные — отдельно, все кредиты и долги вместе.
  const groups = [
    { group: 'bank', title: GROUPS.bank.title, list: active.filter((a) => groupOf(a) === 'bank') },
    { group: 'cash', title: GROUPS.cash.title, list: active.filter((a) => groupOf(a) === 'cash') },
    { group: 'invest', title: GROUPS.invest.title, list: active.filter((a) => groupOf(a) === 'invest') },
    { group: 'property', title: GROUPS.property.title, list: active.filter((a) => groupOf(a) === 'property') },
    { group: 'debts', title: 'Кредиты и долги', list: active.filter(isDebt) },
  ].filter((g) => g.list.length > 0)
  const sumOf = (list: Account[]) => totalBalance(new Map(list.map((a) => [a.id, balances.get(a.id)!])), base, rates)
  const everything = sumOf(active)
  const kinds = new Set(active.map(groupOf))
  const others = !kinds.has('property') ? 'Вместе с инвестициями'
    : kinds.has('invest') ? 'С инвестициями и имуществом' : 'Вместе с имуществом'
  const section = ({ group, title, list }: (typeof groups)[number]) => {
    const { total, missing } = sumOf(list)
    const open = !closed.includes(group)
    return (
      <div className="card account-group" key={group}>
        <button type="button" className="group-head" aria-expanded={open} onClick={() => toggle(group)}>
          <CaretDownIcon className="glyph" weight="bold" aria-hidden="true" />
          <span>{title}</span>
          <span className="amounts">
            {shortMoney(total, base)}
            {missing.length > 0 && <small className="muted">без {missing.join(', ')}</small>}
          </span>
        </button>
        {open && <ul className="accounts-list">{list.map(card)}</ul>}
      </div>
    )
  }

  return (
    <div className="accounts-layout">
      {active.length > 0 ? (
        <BalanceCard accounts={accounts} operations={operations} base={base} rates={rates} />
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
          {/* Одну группу подписывать незачем. */}
          {groups.length > 1 || !active.every(isMoney) ? groups.map(section) : <ul className="card accounts-list">{active.map(card)}</ul>}
          {!active.every(inBalance) && (
            <p className="everything">
              <span>{active.some(isDebt) ? 'Всего с учётом долгов'
                : active.some((a) => isMoney(a) && !inBalance(a)) ? 'Всего на счетах' : others}</span>
              <span className="amounts">
                {shortMoney(everything.total, base)}
                {everything.missing.length > 0 && <small className="muted">без {everything.missing.join(', ')}</small>}
              </span>
            </p>
          )}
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
