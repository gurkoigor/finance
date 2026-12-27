import { ArrowsDownUpIcon, ArrowsSplitIcon, CoinsIcon, CreditCardIcon, XIcon } from '@phosphor-icons/react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { deleteOperation, newId } from '../db/actions'
import { db } from '../db/db'
import { evaluateAmount } from '../domain/calc'
import { buildOperation, type Draft } from '../domain/entry'
import { amountToInput, formatAmount, parseAmount } from '../domain/money'
import { convertWith } from '../domain/rates'
import type { Account, Category, Operation, RateTable } from '../domain/types'
import { CategoryIcon, iconOf } from './CategoryIcon'
import { CategoryPicker } from './CategoryPicker'
import { COMMON_CURRENCIES } from './currencies'
import { today } from './dates'
import { Keypad } from './Keypad'
import { useDateRates } from './useDateRates'
import { useBackClose } from './useBackClose'

const KINDS = { expense: 'Расход', income: 'Доход', transfer: 'Перевод' } as const

export interface FormData {
  accounts: Account[]
  categories: Category[]
  base: string
  rates?: RateTable
}

interface Row {
  categoryId: string
  text: string
}

/** Значение списка «счёт и валюта». */
const pocket = (accountId: string, currency: string) => `${accountId}|${currency}`
const split = (value: string) => {
  const [accountId, currency] = value.split('|')
  return { accountId, currency }
}

/** Строка выбора со значком: маленькая подпись сверху, список под ней. */
function Pick({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <label className="pick">
      <span className="tile" aria-hidden="true">{icon}</span>
      <span>{label}{children}</span>
    </label>
  )
}

export function OperationForm({ operation, onDone, ...data }: FormData & { operation?: Operation; onDone: () => void }) {
  const { accounts, categories, base } = data
  useBackClose(onDone)
  const isTransfer = operation?.kind === 'transfer'
  const first = operation?.legs[0]
  const second = operation?.legs[1]
  const options = accounts
    .filter((a) => !a.archived || operation?.legs.some((l) => l.accountId === a.id))
    .flatMap((a) => a.currencies.map((c) => ({ value: pocket(a.id, c), label: `${a.name} · ${c}` })))

  const [kind, setKind] = useState<Operation['kind']>(operation?.kind ?? 'expense')
  const [date, setDate] = useState(operation?.date ?? today())
  const [note, setNote] = useState(operation?.note ?? '')
  const [source, setSource] = useState(first ? pocket(first.accountId, first.currency) : options[0].value)
  const [target, setTarget] = useState(
    second ? pocket(second.accountId, second.currency) : (options[1] ?? options[0]).value,
  )
  // Для расхода и дохода счёт и валюта суммы выбираются отдельно.
  const usable = accounts.filter((a) => !a.archived || a.id === first?.accountId)
  const [accountId, setAccountId] = useState(first?.accountId ?? usable[0].id)
  // Пустая строка — значение по умолчанию для выбранного счёта.
  const [spentIn, setSpentIn] = useState(operation?.original?.currency ?? first?.currency ?? '')
  const [debit, setDebit] = useState(first?.currency ?? '')
  const [amountText, setAmountText] = useState(() => {
    if (operation?.original) return amountToInput(operation.original.amount, operation.original.currency)
    return first ? amountToInput(Math.abs(first.amount), first.currency) : ''
  })
  // null — вторая сумма считается по курсу, пока её не поправили руками.
  const [otherText, setOtherText] = useState<string | null>(() => {
    if (isTransfer) return amountToInput(second!.amount, second!.currency)
    return operation?.original ? amountToInput(Math.abs(first!.amount), first!.currency) : null
  })

  const categoryKind = kind === 'income' ? 'income' : 'expense'
  const available = categories.filter((c) => c.kind === categoryKind)
  const emptyRow = (): Row => ({ categoryId: '', text: '' })
  const [rows, setRows] = useState<Row[]>(() =>
    operation?.parts.length
      ? operation.parts.map((p) => ({
          categoryId: p.categoryId,
          text: amountToInput(p.originalAmount ?? p.amount, operation.original?.currency ?? first!.currency),
        }))
      : [emptyRow()],
  )
  const [error, setError] = useState('')
  /** Номер части, для которой открыт выбор категории. */
  const [picking, setPicking] = useState<number | null>(null)

  const account = usable.find((a) => a.id === accountId) ?? usable[0]
  const picked = spentIn || account.currencies[0]
  // Если на счёте есть валюта суммы, списываем в ней, иначе — из первой валюты счёта.
  const debitCurrency = account.currencies.includes(debit)
    ? debit
    : account.currencies.includes(picked) ? picked : account.currencies[0]
  const from = kind === 'transfer' ? split(source) : { accountId: account.id, currency: debitCurrency }
  const to = split(target)
  const entryCurrency = kind === 'transfer' ? from.currency : picked
  const otherCurrency = kind === 'transfer' ? to.currency : from.currency
  const converting = otherCurrency !== entryCurrency
  const showOther = kind === 'transfer' || converting

  const { rates, approx, loading } = useDateRates(date, [entryCurrency, otherCurrency, base], data.rates)
  const amount = evaluateAmount(amountText, entryCurrency)
  const inBase = entryCurrency !== base && amount ? convertWith(rates, amount, entryCurrency, base) : null
  // Своя клавиатура видна, пока вводится сумма; для остальных полей открывается системная.
  const [keypad, setKeypad] = useState(!operation)
  const suggested = amount ? convertWith(rates, amount, entryCurrency, otherCurrency) : null
  const other = otherText ?? (suggested === null ? '' : amountToInput(suggested, otherCurrency))

  // Первая строка разбивки получает всё, что не расписано по остальным.
  const rest = (amount ?? 0) - rows.slice(1).reduce((sum, r) => sum + (parseAmount(r.text, entryCurrency) ?? 0), 0)

  const setRow = (index: number, patch: Partial<Row>) =>
    setRows(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      if (loading) throw new Error('Загружаю курс, повторите через секунду')
      if (!amount || amount <= 0) throw new Error('Введите сумму')
      const otherAmount = showOther ? parseAmount(other, otherCurrency) : amount
      if (!otherAmount || otherAmount <= 0) throw new Error(`Введите сумму в ${otherCurrency}`)

      const common = { id: operation?.id ?? newId(), date, note, createdAt: operation?.createdAt ?? Date.now() }
      const draft: Draft =
        kind === 'transfer'
          ? { ...common, kind, from: { ...from, amount }, to: { ...to, amount: otherAmount } }
          : {
              ...common,
              kind,
              leg: { ...from, amount: otherAmount },
              original: converting ? { currency: entryCurrency, amount } : undefined,
              parts: rows.map((r, i) => {
                // Пустая строка — «Без категории».
                const categoryId = available.some((c) => c.id === r.categoryId) ? r.categoryId : ''
                return {
                  categoryId,
                  amount: i === 0 ? rest : (parseAmount(r.text, entryCurrency) ?? 0),
                }
              }),
            }
      await db.saveOperation(buildOperation(draft, { base, rates, approx, previous: operation }))
      onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const pocketSelect = (label: string, value: string, onChange: (v: string) => void) => (
    <Pick icon={<i className={label === 'Откуда' ? 'dot' : 'dot full'} />} label={label}>
      <select value={value} onChange={(e) => { onChange(e.target.value); setOtherText(null) }}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Pick>
  )

  return (
    <form className="entry" onSubmit={(e) => void submit(e)}
      onFocus={(e) => {
        const target = e.target as Element
        // Кнопки клавиатуру не прячут: иначе «Сохранить» уезжает из-под пальца раньше клика.
        if (target.matches('input, select')) setKeypad(target.classList.contains('amount-input'))
      }}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={onDone}><XIcon className="glyph" /></button>
        <div className="segmented" role="group" aria-label="Тип операции">
          {(Object.keys(KINDS) as Operation['kind'][]).map((k) => (
            <button key={k} type="button" aria-pressed={k === kind} onClick={() => { setKind(k); setOtherText(null) }}>
              {KINDS[k]}
            </button>
          ))}
        </div>
      </header>

      <div className="entry-body">
        <div className="hero-entry">
          {inBase !== null && <p className="muted">≈ {formatAmount(inBase, base)}</p>}
          <div className="row">
            <input className="amount-input" aria-label="Сумма" inputMode="none" autoFocus={!operation}
              autoComplete="off" placeholder="0,00" value={amountText}
              onClick={() => setKeypad(true)} onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,+\-−×÷*/]/g, ''))} />
            {kind === 'transfer' ? <strong>{entryCurrency}</strong> : (
              <select className="currency" aria-label="Валюта суммы" value={entryCurrency}
                onChange={(e) => { setSpentIn(e.target.value); setDebit(''); setOtherText(null) }}>
                {[...new Set([...account.currencies, entryCurrency, ...COMMON_CURRENCIES])]
                  .map((c) => <option key={c}>{c}</option>)}
              </select>
            )}
          </div>
          {/[+−×÷]/.test(amountText.slice(1)) && amount !== null && (
            <p className="muted">= {formatAmount(amount, entryCurrency)}</p>
          )}
          <input className="plain" aria-label="Описание" placeholder="Добавить описание" value={note}
            onChange={(e) => setNote(e.target.value)} />
          <input className="plain" aria-label="Дата" type="date" required max={today()} value={date}
            onChange={(e) => { setDate(e.target.value); if (!operation) setOtherText(null) }} />
        </div>

        {kind === 'transfer' ? (
          <div className="route-pick">
            {pocketSelect('Откуда', source, setSource)}
            {pocketSelect('Куда', target, setTarget)}
            <button type="button" className="swap" aria-label="Поменять счета местами"
              onClick={() => { setSource(target); setTarget(source); setOtherText(null) }}>
              <ArrowsDownUpIcon className="glyph" weight="bold" />
            </button>
          </div>
        ) : (
          <>
            <Pick icon={<CreditCardIcon className="glyph" weight="fill" />} label={kind === 'expense' ? 'Со счёта' : 'На счёт'}>
              <select value={account.id}
                onChange={(e) => {
                  setAccountId(e.target.value)
                  setDebit('')
                  setOtherText(null)
                  // Уже введённую сумму не переводим молча в другую валюту.
                  if (amountText) setSpentIn(entryCurrency)
                  else setSpentIn('')
                }}>
                {usable.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Pick>
            {account.currencies.length > 1 && (
              <Pick icon={<CoinsIcon className="glyph" weight="fill" />} label={kind === 'expense' ? 'Списать из' : 'Зачислить в'}>
                <select value={from.currency} onChange={(e) => { setDebit(e.target.value); setOtherText(null) }}>
                  {account.currencies.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Pick>
            )}
          </>
        )}

        {showOther && (
          <div className="extra">
            <label>
              {kind === 'expense' ? 'Списано со счёта' : 'Зачислено'}, {otherCurrency}
              <input className="big" inputMode="decimal" placeholder={loading ? 'загружаю курс…' : '0'} value={other}
                onChange={(e) => setOtherText(e.target.value)} />
            </label>
            {converting && (
              <p className="muted">
                {otherText === null
                  ? suggested === null && amount ? 'Курса нет — введите сумму вручную.'
                    : `Посчитано по курсу${approx ? ' (примерному)' : ''}. Поправьте на фактическую сумму.`
                  : 'Сумма введена вручную.'}
                {otherText !== null && (
                  <button type="button" className="quiet" onClick={() => setOtherText(null)}>Посчитать по курсу</button>
                )}
              </p>
            )}
          </div>
        )}

        {kind !== 'transfer' && (
          <>
            {rows.map((r, i) => (
              <fieldset key={i}>
                <button type="button" className="pick" onClick={() => {
                  // Иначе ввод с клавиатуры уходит в поле под открытым экраном выбора.
                  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
                  setPicking(i)
                }}>
                  <span className="tile"><CategoryIcon name={iconOf(available.find((c) => c.id === r.categoryId))} /></span>
                  <span>
                    <small className="muted">{rows.length > 1 ? `Часть ${i + 1}` : 'Категория'}</small>
                    {available.find((c) => c.id === r.categoryId)?.name ?? 'Без категории'}
                  </span>
                </button>
                <div className="extra">
                  {i > 0 && (
                    <div className="row">
                      <input aria-label={`Сумма части ${i + 1}`} inputMode="decimal" placeholder="0" value={r.text}
                        onChange={(e) => setRow(i, { text: e.target.value })} />
                      <button type="button" aria-label={`Убрать часть ${i + 1}`}
                        onClick={() => setRows(rows.filter((_, x) => x !== i))}><XIcon className="glyph" weight="bold" /></button>
                    </div>
                  )}
                  {rows.length > 1 && i === 0 && (
                    <p className={rest < 0 ? 'error' : 'muted'}>Остаток: {formatAmount(rest, entryCurrency)}</p>
                  )}
                </div>
              </fieldset>
            ))}
            <button type="button" className="split" onClick={() => setRows([...rows, emptyRow()])}>
              <span className="tile" aria-hidden="true"><ArrowsSplitIcon className="glyph" /></span>Разделить транзакцию
            </button>
          </>
        )}

        {operation && (
          <button type="button" className="danger"
            onClick={() => confirm('Удалить операцию?') && void deleteOperation(db, operation.id).then(onDone)}>
            Удалить
          </button>
        )}
      </div>

      {picking !== null && (
        <CategoryPicker categories={categories} kind={categoryKind} value={rows[picking].categoryId}
          onPick={(categoryId) => { setRow(picking, { categoryId }); setPicking(null) }}
          onClose={() => setPicking(null)} />
      )}

      <footer>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary save" type="submit">Сохранить</button>
        {keypad && (
          <Keypad value={amountText} onChange={(v) => { setAmountText(v); setError('') }}
            onEquals={() => amount !== null && setAmountText(amountToInput(amount, entryCurrency))} />
        )}
      </footer>
    </form>
  )
}
