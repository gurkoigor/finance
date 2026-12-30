import { XIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { deleteOperation, fixBalance } from '../../db/actions'
import { db } from '../../db/db'
import { groupOf } from '../../domain/accountGroups'
import { accountBalances } from '../../domain/ledger'
import { amountToInput, parseAmount } from '../../domain/money'
import type { Account, Operation, RateTable } from '../../domain/types'
import { formatDate } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'
import { fixTitle } from '../operations/OperationList'
import { useLeave } from '../shared/useLeave'
import { useSheet } from '../shared/useSheet'
import { useViewer } from '../shared/viewer'

/** Сколько имущество или инвестиции стоят сейчас. Остаток исправляют в самом счёте, см. AccountForm. */
export function WorthForm({ account, operations, base, rates, onDone }: {
  account: Account
  operations: Operation[]
  base: string
  rates?: RateTable
  onDone: () => void
}) {
  const own = accountBalances([account], operations).get(account.id)!
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const textOf = (c: string) => texts[c] ?? amountToInput(own.get(c) ?? 0, c)
  const close = useLeave(account.currencies.map(textOf), onDone)
  const sheet = useSheet(close, `Стоимость: ${account.name}`)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const actual: Record<string, number> = {}
      for (const c of Object.keys(texts)) {
        const amount = parseAmount(texts[c], c)
        if (amount === null) throw new Error(`Неверная сумма, ${c}`)
        actual[c] = amount
      }
      await fixBalance(db, account.id, actual, { base, rates, estimate: true })
      onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <form {...sheet} className="entry" onSubmit={(e) => void submit(e)}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={close}><XIcon className="glyph" /></button>
        <strong>{account.name}</strong>
      </header>
      <div className="entry-body goal-fields">
        <h2>Сколько стоит сейчас</h2>
        {account.currencies.map((c) => {
          const amount = parseAmount(textOf(c), c)
          const diff = amount === null ? 0 : amount - (own.get(c) ?? 0)
          return (
            <div key={c} className="fix-row">
              <div className="row">
                <strong>{c}</strong>
                <input aria-label={`Стоимость ${c}`} inputMode="decimal" value={textOf(c)}
                  onFocus={(e) => e.target.select()} onChange={(e) => setTexts({ ...texts, [c]: e.target.value })} />
              </div>
              {diff !== 0 && (
                <small className="muted">Было {shortMoney(own.get(c) ?? 0, c)}, разница {diff > 0 && '+'}{shortMoney(diff, c)}</small>
              )}
            </div>
          )
        })}
        <p className="muted">
          {groupOf(account) === 'property' ? 'Изменится только капитал. Доходы, расходы и цели останутся прежними.'
            : 'Это справочная сумма: она видна на счёте и в капитале. Вложенное не изменится.'}
        </p>
      </div>
      <footer>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary save" type="submit">Сохранить</button>
      </footer>
    </form>
  )
}

/** Записанное исправление можно посмотреть и удалить. */
export function FixDetail({ operation, account, onDone }: { operation: Operation; account?: Account; onDone: () => void }) {
  const sheet = useSheet(onDone, fixTitle(operation, account))
  const [leg] = operation.legs
  const viewer = useViewer()
  return (
    <form {...sheet} className="entry" onSubmit={(e) => e.preventDefault()}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={onDone}><XIcon className="glyph" /></button>
        <strong>{fixTitle(operation, account)}</strong>
      </header>
      <div className="entry-body goal-fields">
        <p className="total">{leg.amount > 0 && '+'}{shortMoney(leg.amount, leg.currency)}</p>
        <p className="muted">{[account?.name, formatDate(operation.date), operation.note].filter(Boolean).join(' · ')}</p>
        <p className="muted">Не считается доходом или расходом.</p>
        {!viewer && (
          <button type="button" className="danger"
            onClick={() => confirm('Удалить запись? Сумма на счёте изменится.') && void deleteOperation(db, operation.id).then(onDone)}>
            Удалить
          </button>
        )}
      </div>
    </form>
  )
}
