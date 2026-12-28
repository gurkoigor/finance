import { EyeIcon, EyeSlashIcon, WalletIcon } from '@phosphor-icons/react'
import { inBalance } from '../../domain/accountGroups'
import { accountBalances, totalBalance } from '../../domain/ledger'
import type { Account, Operation, RateTable } from '../../domain/types'
import { formatDate } from '../shared/dates'
import { hideSums, useSumsHidden } from '../shared/hiddenSums'
import { shortMoney } from '../shared/shortMoney'

interface Props {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
  featured?: boolean
}

/** Общий баланс по счетам вне архива: обычно банки и наличные, см. inBalance. */
export function BalanceCard({ accounts, operations, base, rates, featured = false }: Props) {
  const active = accounts.filter((a) => !a.archived && inBalance(a))
  const balances = accountBalances(active, operations)
  const { total, missing } = totalBalance(balances, base, rates)
  const hidden = useSumsHidden()
  const foreign = active.flatMap((a) => a.currencies).filter((c) => c !== base)

  return (
    <section className={`hero${featured ? ' featured' : ''}`}>
      <button type="button" className="hide-sums" aria-pressed={hidden} aria-label="Скрыть суммы" onClick={() => hideSums(!hidden)}>
        {hidden ? <EyeSlashIcon className="glyph" weight="bold" /> : <EyeIcon className="glyph" weight="bold" />}
      </button>
      <p className="title"><WalletIcon className="glyph" weight="fill" />Общий баланс</p>
      <p className="total">{shortMoney(total, base)}</p>
      {missing.length > 0 && <p><strong>Без учёта {missing.join(', ')}: нет курса</strong></p>}
      {foreign.length > 0 && rates?.date && <p>По курсу на {formatDate(rates.date)}</p>}
    </section>
  )
}
