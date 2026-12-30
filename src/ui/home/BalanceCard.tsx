import { CaretRightIcon, EyeIcon, EyeSlashIcon, WalletIcon } from '@phosphor-icons/react'
import { inBalance } from '../../domain/accountGroups'
import { mainBalances, totalBalance } from '../../domain/ledger'
import type { Account, Operation, RateTable } from '../../domain/types'
import { formatDate } from '../shared/dates'
import { hideSums, useSumsHidden } from '../shared/hiddenSums'
import { shortMoney } from '../shared/shortMoney'

interface Props {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
  /** На главной нажатие на карточку открывает счета, из которых баланс складывается. */
  onOpen?: () => void
  /** Мигающая точка: такая же стоит у счетов, из которых сложен баланс. */
  marked?: boolean
}

/** Общий баланс по счетам вне архива: обычно банки и наличные, см. inBalance. */
export function BalanceCard({ accounts, operations, base, rates, onOpen, marked }: Props) {
  const active = accounts.filter((a) => !a.archived && inBalance(a))
  const balances = mainBalances(active, operations)
  const { total, missing } = totalBalance(balances, base, rates)
  const hidden = useSumsHidden()
  const foreign = active.flatMap((a) => a.currencies).filter((c) => c !== base)

  return (
    <section className="hero featured">
      <button type="button" className="hide-sums" aria-pressed={hidden} aria-label="Скрыть суммы" onClick={() => hideSums(!hidden)}>
        {hidden ? <EyeSlashIcon className="glyph" weight="bold" /> : <EyeIcon className="glyph" weight="bold" />}
      </button>
      <p className="title"><WalletIcon className="glyph" weight="fill" />Общий баланс{marked && <i className="live-dot" aria-hidden="true" />}{onOpen && <CaretRightIcon className="glyph caret" weight="bold" />}</p>
      <p className="total">{shortMoney(total, base)}</p>
      {missing.length > 0 && <p><strong>Без учёта {missing.join(', ')}: нет курса</strong></p>}
      {foreign.length > 0 && rates?.date && <p>По курсу на {formatDate(rates.date)}</p>}
      {/* Поверх всей карточки, но под «глазом»: кнопку в кнопку вкладывать нельзя. */}
      {onOpen && <button type="button" className="open-accounts" aria-label="Из чего складывается баланс" onClick={onOpen} />}
    </section>
  )
}
