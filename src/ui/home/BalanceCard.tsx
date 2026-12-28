import { WalletIcon } from '@phosphor-icons/react'
import { isMoney } from '../../domain/accountGroups'
import { accountBalances, totalBalance } from '../../domain/ledger'
import type { ManualRates } from '../../domain/rates'
import type { Account, Operation, RateTable } from '../../domain/types'
import { formatDate } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'

interface Props {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
  manual: ManualRates
  featured?: boolean
}

/** Общий баланс по счетам вне архива; на главной (featured) — только деньги, без имущества и долгов. */
export function BalanceCard({ accounts, operations, base, rates, manual, featured = false }: Props) {
  const all = accounts.filter((a) => !a.archived)
  const active = featured ? all.filter(isMoney) : all
  const balances = accountBalances(active, operations)
  const { total, missing } = totalBalance(balances, base, rates)
  const foreign = active.flatMap((a) => a.currencies).filter((c) => c !== base)
  const byHand = [...new Set([...foreign, base])].filter((c) => manual[c])

  return (
    <section className={`hero${featured ? ' featured' : ''}`}>
      <p className="title"><WalletIcon className="glyph" weight="fill" />{active.length < all.length ? 'Деньги на счетах' : 'Общий баланс'}</p>
      <p className="total">{shortMoney(total, base)}</p>
      {missing.length > 0 && <p><strong>Без учёта {missing.join(', ')}: нет курса</strong></p>}
      {foreign.length > 0 && rates?.date && <p>По курсу на {formatDate(rates.date)}</p>}
      {foreign.length > 0 && byHand.length > 0 && <p>Вручную: {byHand.join(', ')}</p>}
    </section>
  )
}
