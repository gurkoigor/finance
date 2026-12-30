import { CaretRightIcon, XIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { archiveAccount, deleteAccount, newId, updateAccount } from '../../db/actions'
import { db } from '../../db/db'
import { amountToInput, parseAmount } from '../../domain/money'
import { groupOf, isMoney } from '../../domain/accountGroups'
import { accountBalances, paidBalances } from '../../domain/ledger'
import type { Account, AccountGroup, Operation, RateTable } from '../../domain/types'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { shortMoney } from '../shared/shortMoney'
import { dayTitle } from '../shared/dates'
import { useLeave } from '../shared/useLeave'
import { useSheet } from '../shared/useSheet'
import { GroupIcon, GroupPicker, GROUPS } from './groups'

const toInput = (amount: number, currency: string) => (amount ? amountToInput(amount, currency) : '')

interface Props {
  account?: Account
  /** Операции — для готового счёта: по ним видно остаток и можно ли удалить. */
  operations?: Operation[]
  /** Операции счёта с будущей датой: их деньги могли уже прийти. */
  planned?: Operation[]
  rates?: RateTable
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

function AccountFields({ account, operations = [], planned = [], rates, order, defaultCurrency, onDone, initialGroup }: Props & { initialGroup: AccountGroup }) {
  const [name, setName] = useState(account?.name ?? '')
  const [group, setGroup] = useState(initialGroup)
  const [picking, setPicking] = useState(false)
  /** По счёту уже есть операции: правим сумму на сегодня, разница станет записью. Иначе — начальную. */
  const live = !!account && !account.archived && initialGroup !== 'property'
    && operations.some((o) => o.legs.some((l) => l.accountId === account.id))
  const now = account && accountBalances([account], operations).get(account.id)!
  const own = live && initialGroup === 'invest' ? paidBalances([account], operations).get(account.id)! : now
  const sums: Record<string, number> = live ? Object.fromEntries(own!) : account?.opening ?? {}
  /** Долг вводится без минуса: в счёт он запишется отрицательным. */
  const [owe, setOwe] = useState(
    initialGroup === 'loan' || (initialGroup === 'debt' && Object.values(Object.values(sums).some(Boolean) ? sums : account?.opening ?? {}).some((v) => v < 0)))
  const [rows, setRows] = useState(
    (account?.currencies ?? [defaultCurrency]).map((c) => {
      const text = toInput(sums[c] ?? 0, c)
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
  /** Денег стало меньше: обычно это забытая трата, но можно просто поправить остаток. */
  const [spent, setSpent] = useState(true)
  const [custom, setCustom] = useState('')
  const [error, setError] = useState('')
  const close = useLeave([name, group, rows, owe, credit, tax, counted, custom], onDone)
  const sheet = useSheet(close, account ? 'Счёт' : 'Новый счёт')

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
    const typed: Record<string, number> = {}
    for (const row of rows) {
      const amount = row.opening.trim() ? parseAmount(row.opening, row.currency) : 0
      if (amount === null) return setError(`Неверный остаток ${row.currency}`)
      typed[row.currency] = owe && amount ? -amount : amount
    }
    // У счёта с операциями начальная сумма остаётся прежней: прошлые месяцы не меняются.
    const opening = live ? Object.fromEntries(rows.map((r) => [r.currency, account.opening[r.currency] ?? 0])) : typed
    const actual = live && group === initialGroup
      ? Object.fromEntries(Object.entries(typed).filter(([c, amount]) => amount !== (sums[c] ?? 0))) : {}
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
    if (!archived || account?.archived) return void run(() => updateAccount(db, next, actual, { base: defaultCurrency, rates, spent: forgotten && spent }))
    if (Object.keys(actual).length) return setError('Сначала сохраните новую сумму, потом убирайте счёт в архив')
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

  /** На сколько введённая сумма отличается от той, что сейчас на счёте. */
  const diffOf = (row: { currency: string; opening: string }) => {
    const amount = live && group === initialGroup ? parseAmount(row.opening.trim() || '0', row.currency) : null
    return amount === null ? 0 : (owe ? -amount : amount) - (sums[row.currency] ?? 0)
  }
  const changed = rows.some((r) => diffOf(r) !== 0)
  /** Прибавка или обмен одной валюты на другую расходом быть не могут. */
  const forgotten = changed && (group === 'bank' || group === 'cash') && rows.every((r) => diffOf(r) <= 0)
  const explain = (diff: number, currency: string) => {
    const signed = `${diff > 0 ? '+' : ''}${shortMoney(diff, currency)}`
    if (isDebt(group)) return `Было ${shortMoney(Math.abs(sums[currency] ?? 0), currency)}. В доходы и расходы разница не попадёт`
    return forgotten && spent ? `Запишется расход ${shortMoney(-diff, currency)}, в «Прочее»`
      : `Запишется корректировка ${signed}, не доход и не расход`
  }

  return (
    <form {...sheet} className="entry" onSubmit={submit}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={close}><XIcon className="glyph" /></button>
        <strong>{account ? 'Счёт' : 'Новый счёт'}</strong>
      </header>
      <div className="entry-body goal-fields">
        <button type="button" className="group-row" onClick={() => setPicking(true)}>
          <span className="tile" aria-hidden="true"><GroupIcon group={group} /></span>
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

        <h2>{!live ? account && group === 'property' ? 'Заплатили до начала учёта' : GROUPS[group].amount
          : isDebt(group) ? GROUPS[group].amount : group === 'invest' ? 'Сколько вложено' : 'Сейчас на счёте'}</h2>
        {live && group !== initialGroup ? <p className="muted">Вид счёта изменён. Сохраните, потом можно будет исправить сумму.</p> : rows.map((r) => (
          <div className="fix-row" key={r.currency}>
            <div className="row">
              <strong>{r.currency}</strong>
              <input
                aria-label={`${live ? 'Остаток' : 'Начальный остаток'} ${r.currency}`}
                inputMode="decimal"
                placeholder="0"
                value={r.opening}
                onChange={(e) => update(r.currency, e.target.value)}
              />
              {/* На цифровой клавиатуре телефона нет минуса. */}
              {!isDebt(group) && group !== 'property' && <button type="button" aria-label={`Сменить знак ${r.currency}`}
                onClick={() => update(r.currency, flip(r.opening))}>±</button>}
              <button type="button" aria-label={`Убрать ${r.currency}`}
                onClick={() => setRows(rows.filter((x) => x !== r))}><XIcon className="glyph" weight="bold" /></button>
            </div>
            {diffOf(r) !== 0 && <small className="muted">{explain(diffOf(r), r.currency)}</small>}
          </div>
        ))}
        {forgotten && (
          <label className="switch">
            <span>Это забытый расход<small>Попадёт в бюджет месяца</small></span>
            <input type="checkbox" role="switch" checked={spent} onChange={(e) => setSpent(e.target.checked)} />
          </label>
        )}
        {changed && group === 'invest' && [...now!].some(([c, amount]) => amount !== own!.get(c)) && (
          <p className="muted">Текущая стоимость останется прежней.</p>
        )}
        {changed && planned.length > 0 && (
          <p className="error">
            Есть операции, которые ещё не учтены: {planned.map((o) => `${dayTitle(o.date)} ${o.legs.filter((l) => l.accountId === account!.id)
              .map((l) => `${l.amount > 0 ? '+' : ''}${shortMoney(l.amount, l.currency)}`).join(', ')}`).join('; ')}. Не вносите их сюда, иначе посчитаются дважды.
          </p>
        )}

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
