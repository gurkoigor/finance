import { CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { groupOf, inBalance, isDebt, isMoney } from '../../domain/accountGroups'
import { accountBalances, accountTotal, mainBalances, totalBalance } from '../../domain/ledger'
import { shortMoney } from '../shared/shortMoney'
import type { Account, Operation, RateTable } from '../../domain/types'
import { AccountForm } from './AccountForm'
import { BalanceCard } from '../home/BalanceCard'
import { EmptyState } from '../shared/EmptyState'
import { PlusButton } from '../shared/PlusButton'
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
  const allCounted = active.every(inBalance)
  /** nested — внутри группы: значок вида стоит в её шапке, а у счёта — точка: зелёная, если он входит в общий баланс. */
  const card = (a: Account, nested = false) => {
    const { amount, currency, missing, native } = accountTotal(balances.get(a.id)!, base, rates)
    const now = accountTotal(worth.get(a.id)!, base, rates).amount
    return (
      <li key={a.id}>
        <button className="account operation" onClick={() => onOpen(a.id)}>
          {!nested && <span className="tile" aria-hidden="true"><GroupIcon group={groupOf(a)} /></span>}
          {nested && <i className={inBalance(a) ? 'counted on' : 'counted'} role="img" aria-label={inBalance(a) ? 'В общем балансе' : 'Не в общем балансе'} />}
          <span className="what">{a.name}</span>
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
  /** Одну группу подписывать незачем, если все её счета входят в общий баланс. */
  const grouped = groups.length > 1 || !(allCounted && active.every(isMoney))
  const sumOf = (list: Account[], from = balances) => totalBalance(new Map(list.map((a) => [a.id, from.get(a.id)!])), base, rates)
  const all = sumOf(active)
  const allNow = sumOf(active, worth)
  const section = ({ group, title, list }: (typeof groups)[number]) => {
    const { total, missing } = sumOf(list)
    const open = !closed.includes(group)
    return (
      <div className="account-group" key={group}>
        <button type="button" className="group-head" aria-expanded={open} onClick={() => toggle(group)}>
          <span className="tile" aria-hidden="true"><GroupIcon group={groupOf(list[0])} /></span>
          <span className="what">{title}</span>
          <span className="amounts">
            {shortMoney(total, base)}
            {missing.length > 0 && <small className="muted">без {missing.join(', ')}</small>}
          </span>
          <CaretDownIcon className="glyph caret" weight="bold" aria-hidden="true" />
        </button>
        {open && <ul className="accounts-list nested">{list.map((a) => card(a, true))}</ul>}
      </div>
    )
  }

  return (
    <div className="accounts-layout">
      {active.length > 0 ? (
        <BalanceCard accounts={accounts} operations={operations} base={base} rates={rates} marked={grouped} />
      ) : (
        <EmptyState title="Счетов пока нет" text="Добавьте первый счёт, чтобы записывать операции и видеть общий баланс."
          action="Добавить счёт" onAction={() => setAdding(true)} />
      )}
      {active.length > 0 && (
        <section className="goals-section accounts-section">
          <div className="head">
            <h2>
              Счета
              {/* Когда все счета входят в общий баланс, эта сумма уже стоит в карточке. */}
              {!allCounted && (
                <span className="all-sum">
                  всего {shortMoney(all.total, base)}{all.missing.length > 0 && ` без ${all.missing.join(', ')}`}
                  {/* Вложенное и текущая стоимость — как в строке счёта; вторая сумма стоит и в «Капитале». */}
                  {!all.missing.length && !allNow.missing.length && allNow.total !== all.total && <small>сейчас {shortMoney(allNow.total, base)}</small>}
                </span>
              )}
            </h2>
            <PlusButton label="Добавить счёт" onClick={() => setAdding(true)} />
          </div>
          {grouped ? groups.map(section) : <ul className="full accounts-list">{active.map((a) => card(a))}</ul>}
        </section>
      )}
      {accounts.length > 0 && <GoalsSection accounts={accounts} operations={operations} base={base} rates={rates} />}
      {archived.length > 0 && (
        <details>
          <summary className="muted">Архив (не входит в общий баланс)</summary>
          <ul className="full accounts-list">{archived.map((a) => card(a))}</ul>
        </details>
      )}
      {adding && (
        <AccountForm order={Math.max(-1, ...accounts.map((a) => a.order)) + 1} defaultCurrency={base} onDone={() => setAdding(false)} />
      )}
    </div>
  )
}
