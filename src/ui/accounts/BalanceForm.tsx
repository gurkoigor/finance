import { XIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { deleteOperation, fixBalance } from '../../db/actions'
import { db } from '../../db/db'
import { groupOf, isMoney, mayGoNegative } from '../../domain/accountGroups'
import { accountBalances } from '../../domain/ledger'
import { amountToInput, parseAmount } from '../../domain/money'
import type { Account, Operation, RateTable } from '../../domain/types'
import { dayTitle, formatDate } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'
import { useBackClose } from '../shared/useBackClose'

/** Сколько на счёте на самом деле. Что станет с разницей — см. fixBalance. */
export function BalanceForm({ account, operations, planned, base, rates, onDone }: {
  account: Account
  operations: Operation[]
  /** Операции счёта с будущей датой: их деньги могли уже прийти. */
  planned: Operation[]
  base: string
  rates?: RateTable
  onDone: () => void
}) {
  useBackClose(onDone)
  const own = accountBalances([account], operations).get(account.id)!
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const property = groupOf(account) === 'property'
  const priced = ['invest', 'property'].includes(groupOf(account))
  const textOf = (c: string) => texts[c] ?? amountToInput(own.get(c) ?? 0, c)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const actual: Record<string, number> = {}
      for (const c of Object.keys(texts)) {
        const amount = parseAmount(texts[c], c)
        if (amount === null) throw new Error(`Неверная сумма, ${c}`)
        actual[c] = amount
      }
      await fixBalance(db, account.id, actual, { base, rates })
      onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <form className="entry" onSubmit={(e) => void submit(e)}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={onDone}><XIcon className="glyph" /></button>
        <strong>{account.name}</strong>
      </header>
      <div className="entry-body goal-fields">
        <h2>{priced ? 'Сколько стоит сейчас' : 'Сколько на счёте на самом деле'}</h2>
        {account.currencies.map((c) => {
          const amount = parseAmount(textOf(c), c)
          const diff = amount === null ? 0 : amount - (own.get(c) ?? 0)
          return (
            <div key={c} className="fix-row">
              <div className="row">
                <strong>{c}</strong>
                <input aria-label={`Остаток ${c}`} inputMode="decimal" value={textOf(c)}
                  onFocus={(e) => e.target.select()} onChange={(e) => setTexts({ ...texts, [c]: e.target.value })} />
                {mayGoNegative(account) && (
                  <button type="button" aria-label={`Сменить знак ${c}`}
                    onClick={() => setTexts({ ...texts, [c]: textOf(c).startsWith('-') ? textOf(c).slice(1) : `-${textOf(c)}` })}>±</button>
                )}
              </div>
              {diff !== 0 && (
                <small className="muted">
                  {!isMoney(account) ? `Было ${shortMoney(own.get(c) ?? 0, c)}, разница ${diff > 0 ? '+' : ''}${shortMoney(diff, c)}`
                    : diff < 0 ? `Запишется расход ${shortMoney(-diff, c)}` : `Запишется возврат ${shortMoney(diff, c)}, расходы уменьшатся`}
                </small>
              )}
            </div>
          )
        })}
        {planned.length > 0 && (
          <p className="error">
            Есть операции, которые ещё не учтены: {planned.map((o) => `${dayTitle(o.date)} ${o.legs.filter((l) => l.accountId === account.id)
              .map((l) => `${l.amount > 0 ? '+' : ''}${shortMoney(l.amount, l.currency)}`).join(', ')}`).join('; ')}. Не вносите их сюда, иначе посчитаются дважды.
          </p>
        )}
        <p className="muted">
          {isMoney(account) ? 'Разница попадёт в расходы, в «Прочее». Категорию можно выбрать потом. Забытый доход лучше записать через «+».'
            : property ? 'Изменится только капитал. Доходы, расходы и цели останутся прежними.' : 'Разница не попадёт в доходы и расходы.'}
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
  useBackClose(onDone)
  const [leg] = operation.legs
  return (
    <div className="entry">
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={onDone}><XIcon className="glyph" /></button>
        <strong>Новая сумма</strong>
      </header>
      <div className="entry-body goal-fields">
        <p className="total">{leg.amount > 0 && '+'}{shortMoney(leg.amount, leg.currency)}</p>
        <p className="muted">{[account?.name, formatDate(operation.date), operation.note].filter(Boolean).join(' · ')}</p>
        <p className="muted">Не считается доходом или расходом.</p>
        <button type="button" className="danger"
          onClick={() => confirm('Удалить запись? Сумма на счёте изменится.') && void deleteOperation(db, operation.id).then(onDone)}>
          Удалить
        </button>
      </div>
    </div>
  )
}
