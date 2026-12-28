import { CaretRightIcon, XIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { archiveAccount, deleteAccount, newId, saveAccount } from '../../db/actions'
import { db } from '../../db/db'
import { amountToInput, parseAmount } from '../../domain/money'
import { groupOf, isMoney } from '../../domain/accountGroups'
import { accountBalances } from '../../domain/ledger'
import type { Account, AccountGroup, Operation } from '../../domain/types'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { shortMoney } from '../shared/shortMoney'
import { useBackClose } from '../shared/useBackClose'
import { GroupIcon, GroupPicker, GROUPS } from './groups'

const toInput = (amount: number, currency: string) => (amount ? amountToInput(amount, currency) : '')

interface Props {
  account?: Account
  /** Операции — для готового счёта: по ним видно остаток и можно ли удалить. */
  operations?: Operation[]
  order: number
  defaultCurrency: string
  onDone: () => void
}

const flip = (text: string) => (text.startsWith('-') ? text.slice(1) : text && `-${text}`)
const isDebt = (group: AccountGroup) => group === 'loan' || group === 'debt'

/** Новый счёт начинается с выбора вида, у готового вид меняется в форме. */
export function AccountForm(props: Props) {
  const [group, setGroup] = useState(props.account && groupOf(props.account))
  return group
    ? <AccountFields {...props} initialGroup={group} />
    : <GroupPicker onPick={setGroup} onClose={props.onDone} />
}

function AccountFields({ account, operations = [], order, defaultCurrency, onDone, initialGroup }: Props & { initialGroup: AccountGroup }) {
  useBackClose(onDone)
  const [name, setName] = useState(account?.name ?? '')
  const [group, setGroup] = useState(initialGroup)
  const [picking, setPicking] = useState(false)
  /** Долг вводится без минуса: в счёт он запишется отрицательным. */
  const [owe, setOwe] = useState(
    initialGroup === 'loan' || (initialGroup === 'debt' && Object.values(account?.opening ?? {}).some((v) => v < 0)))
  const [rows, setRows] = useState(
    (account?.currencies ?? [defaultCurrency]).map((c) => {
      const text = toInput(account?.opening[c] ?? 0, c)
      return { currency: c, opening: owe ? flip(text) : text }
    }),
  )
  const pickGroup = (next: AccountGroup) => {
    const negative = rows.some((r) => r.opening.startsWith('-')) !== owe
    const nextOwe = next === 'loan' || (next === 'debt' && negative)
    // Сумма остаётся той же, меняется только то, с минусом ли её показывать.
    if (nextOwe !== owe && (owe || negative)) setRows(rows.map((r) => ({ ...r, opening: flip(r.opening) })))
    setOwe(nextOwe)
    setGroup(next)
    setPicking(false)
  }
  const [credit, setCredit] = useState(account?.credit ?? false)
  const [tax, setTax] = useState(account?.tax ? String(account.tax).replace('.', ',') : '')
  /** Пока человек не трогал переключатель, он следует за видом счёта. */
  const [counted, setCounted] = useState(account?.inBalance)
  const [custom, setCustom] = useState('')
  const [error, setError] = useState('')

  const update = (currency: string, opening: string) =>
    setRows(rows.map((r) => (r.currency === currency ? { ...r, opening } : r)))

  const add = (code: string) => {
    const currency = code.trim().toUpperCase()
    if (!/^[A-Z0-9]{3,6}$/.test(currency)) return setError('Код валюты — 3–6 латинских букв')
    if (!rows.some((r) => r.currency === currency)) setRows([...rows, { currency, opening: '' }])
    setCustom('')
    setError('')
  }

  const run = async (action: () => Promise<void>) => {
    try {
      await action()
      onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const save = (archived: boolean) => {
    const opening: Record<string, number> = {}
    for (const row of rows) {
      const amount = row.opening.trim() ? parseAmount(row.opening, row.currency) : 0
      if (amount === null) return setError(`Неверный остаток ${row.currency}`)
      opening[row.currency] = owe && amount ? -amount : amount
    }
    const percent = group === 'invest' && tax.trim() ? Number(tax.trim().replace(',', '.')) : 0
    if (!(percent >= 0 && percent <= 100)) return setError('Налог — от 0 до 100 %')
    const next: Account = {
      id: account?.id ?? newId(),
      name,
      currencies: rows.map((r) => r.currency),
      opening,
      order: account?.order ?? order,
      archived,
      group,
      ...(credit && group === 'bank' ? { credit } : {}),
      ...(percent ? { tax: percent } : {}),
    }
    if (counted !== undefined && counted !== isMoney(next)) next.inBalance = counted
    if (!archived || account?.archived) return void run(() => saveAccount(db, next))
    const left = [...accountBalances([next], operations).get(next.id)!].filter(([, amount]) => amount)
      .map(([currency, amount]) => shortMoney(amount, currency)).join(', ')
    if (left && !confirm(`На счёте осталось ${left}. Если эти деньги у вас, сначала переведите их на другой счёт. `
      + 'Если их уже не достать, остаток спишется: из баланса он пропадёт, но в расходы не попадёт. Убрать в архив?')) return
    void run(() => archiveAccount(db, next))
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save(account?.archived ?? false)
  }

  return (
    <form className="entry" onSubmit={submit}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={onDone}><XIcon className="glyph" /></button>
        <strong>{account ? 'Счёт' : 'Новый счёт'}</strong>
      </header>
      <div className="entry-body goal-fields">
        <button type="button" className="group-row" onClick={() => setPicking(true)}>
          <span className="tile"><GroupIcon group={group} /></span>
          <span>{GROUPS[group].title}</span>
          <CaretRightIcon className="glyph caret" aria-hidden="true" />
        </button>
        <label>
          Название
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`Например, ${GROUPS[group].example}`} />
        </label>

        {group === 'bank' && <label className="switch">
          <span>Кредитная карта<small>Может уходить в минус без предупреждения</small></span>
          <input type="checkbox" role="switch" checked={credit} onChange={(e) => setCredit(e.target.checked)} />
        </label>}
        <label className="switch">
          <span>Учитывать в общем балансе<small>На «Капитал» и бюджет не влияет</small></span>
          <input type="checkbox" role="switch" checked={counted ?? (group === 'bank' || group === 'cash')}
            onChange={(e) => setCounted(e.target.checked)} />
        </label>
        {group === 'invest' && (
          <label>
            Налог с прибыли при выводе, %
            <input inputMode="decimal" placeholder="Необязательно" value={tax} onChange={(e) => setTax(e.target.value)} />
          </label>
        )}
        {group === 'debt' && (
          <div className="segmented two" role="group" aria-label="Кто должен">
            <button type="button" aria-pressed={!owe} onClick={() => setOwe(false)}>Мне должны</button>
            <button type="button" aria-pressed={owe} onClick={() => setOwe(true)}>Я должен</button>
          </div>
        )}

        <h2>{GROUPS[group].amount}</h2>
        {rows.map((r) => (
          <div className="row" key={r.currency}>
            <strong>{r.currency}</strong>
            <input
              aria-label={`Начальный остаток ${r.currency}`}
              inputMode="decimal"
              placeholder="0"
              value={r.opening}
              onChange={(e) => update(r.currency, e.target.value)}
            />
            {/* На цифровой клавиатуре телефона нет минуса. */}
            {!isDebt(group) && group !== 'property' && <button type="button" aria-label={`Сменить знак ${r.currency}`}
              onClick={() => update(r.currency, r.opening.startsWith('-') ? r.opening.slice(1) : `-${r.opening}`)}>±</button>}
            <button type="button" aria-label={`Убрать ${r.currency}`}
              onClick={() => setRows(rows.filter((x) => x !== r))}><XIcon className="glyph" weight="bold" /></button>
          </div>
        ))}

        <label>
          Добавить валюту
          <select value="" onChange={(e) => add(e.target.value)}>
            <option value="" disabled>Выбрать…</option>
            {COMMON_CURRENCIES.filter((c) => !rows.some((r) => r.currency === c)).map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <div className="row">
          <input aria-label="Другой код валюты" placeholder="Другой код" value={custom}
            autoCapitalize="characters" onChange={(e) => setCustom(e.target.value)} />
          <button type="button" onClick={() => add(custom)}>Добавить</button>
        </div>
        {account && (
          <>
            <button type="button" onClick={() => save(!account.archived)}>
              {account.archived ? 'Вернуть из архива' : 'В архив'}
            </button>
            {operations.some((o) => o.legs.some((l) => l.accountId === account.id)) ? (
              !account.archived && <p className="muted">Закрыли счёт — уберите его в архив: операции и отчёты сохранятся.</p>
            ) : (
              <button type="button" className="danger"
                onClick={() => confirm(`Удалить счёт «${account.name}»?`) && void run(() => deleteAccount(db, account.id))}>
                Удалить
              </button>
            )}
          </>
        )}
      </div>
      <footer>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary save" type="submit">Сохранить</button>
      </footer>
      {picking && <GroupPicker value={group} onPick={pickGroup} onClose={() => setPicking(false)} />}
    </form>
  )
}
