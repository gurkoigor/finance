import { ArrowsDownUpIcon, ArrowsLeftRightIcon, ArrowUUpLeftIcon, CalendarBlankIcon, CoinsIcon, CreditCardIcon, NotePencilIcon, WarningCircleIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { deleteOperation, newId } from '../../db/actions'
import { db } from '../../db/db'
import { isRefund, shortage } from '../../domain/ledger'
import { evaluateAmount } from '../../domain/calc'
import { buildOperation, type Draft } from '../../domain/entry'
import { amountToInput, formatAmount, parseAmount } from '../../domain/money'
import { frequentCategories } from '../../domain/history'
import { convertWith } from '../../domain/rates'
import { CORRECTION_CATEGORIES } from '../../domain/saldo'
import { readSplit, rowsOf, splitParts } from '../../domain/splitDraft'
import type { Account, Category, CategoryPlan, Operation, RateTable } from '../../domain/types'
import { AmountField, caretToEnd } from './AmountField'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { today } from '../shared/dates'
import { FixDetail } from '../accounts/BalanceForm'
import { Keypad } from './Keypad'
import { Pick } from './Pick'
import { SplitRows, type OpenStep } from './SplitRows'
import { SplitStep } from './SplitStep'
import { useDateRates } from '../shared/useDateRates'
import { useBackClose } from '../shared/useBackClose'
import { REST } from '../shared/CategoryIcon'

const KINDS = { expense: 'Расход', income: 'Доход', transfer: 'Перевод' } as const
type Kind = keyof typeof KINDS

export interface FormData {
  operations: Operation[]
  accounts: Account[]
  categories: Category[]
  plans: CategoryPlan[]
  base: string
  rates?: RateTable
  /** Счёт, который подставляется в новую операцию. */
  lastAccountId?: string
}

/** Значение списка «счёт и валюта». */
const pocket = (accountId: string, currency: string) => `${accountId}|${currency}`
const fromPocket = (value: string) => {
  const [accountId, currency] = value.split('|')
  return { accountId, currency }
}

interface Props extends FormData {
  operation?: Operation
  onDone: () => void
}

/** Форма операции; «Повторить» открывает её заново с теми же полями и сегодняшней датой. */
export function OperationForm(props: Props) {
  const [copying, setCopying] = useState(false)
  const { operation } = props
  if (operation?.kind === 'fix')
    return <FixDetail operation={operation} account={props.accounts.find((a) => a.id === operation.legs[0].accountId)} onDone={props.onDone} />
  return <OperationFields key={String(copying)} {...props} copying={copying} onRepeat={() => setCopying(true)} />
}

function OperationFields({ operation, copying, onDone, onRepeat, ...data }: Props & { copying: boolean; onRepeat: () => void }) {
  /** Что правим; у новой операции и у копии этого нет. */
  const existing = copying ? undefined : operation
  const { accounts, categories, base } = data
  useBackClose(onDone)
  const isTransfer = operation?.kind === 'transfer'
  const first = operation?.legs[0]
  const second = operation?.legs[1]
  const options = accounts
    .filter((a) => !a.archived || operation?.legs.some((l) => l.accountId === a.id))
    .flatMap((a) => a.currencies.map((c) => ({ value: pocket(a.id, c), label: `${a.name} · ${c}` })))

  const [kind, setKind] = useState<Kind>((operation?.kind as Kind | undefined) ?? 'expense')
  const [returned, setReturned] = useState(!!operation && isRefund(operation))
  const refund = kind === 'expense' && returned
  const [date, setDate] = useState(existing?.date ?? today())
  const [note, setNote] = useState(operation?.note ?? '')
  const [source, setSource] = useState(first ? pocket(first.accountId, first.currency) : options[0].value)
  const [target, setTarget] = useState(
    second ? pocket(second.accountId, second.currency) : (options[1] ?? options[0]).value,
  )
  // Для расхода и дохода счёт и валюта суммы выбираются отдельно.
  const usable = accounts.filter((a) => !a.archived || a.id === first?.accountId)
  const [accountId, setAccountId] = useState(first?.accountId ?? data.lastAccountId ?? usable[0].id)
  // Пустая строка — значение по умолчанию для выбранного счёта.
  const [spentIn, setSpentIn] = useState(operation?.original?.currency ?? first?.currency ?? '')
  const [debit, setDebit] = useState(first?.currency ?? '')
  const [amountText, setAmountText] = useState(() => {
    if (operation?.original) return amountToInput(operation.original.amount, operation.original.currency)
    return first ? amountToInput(Math.abs(first.amount), first.currency) : ''
  })
  // null — вторая сумма считается по курсу, пока её не поправили руками.
  const [otherText, setOtherText] = useState<string | null>(null)
  /** Записанная вторая сумма: остаётся, пока не тронули сумму и валюты. */
  const [saved, setSaved] = useState(() => {
    // Для копии вторая сумма считается по сегодняшнему курсу.
    if (copying) return
    if (isTransfer) return { kind, amount: -first!.amount, from: first!.currency, other: second!.amount, to: second!.currency }
    const original = operation?.original
    return original && { kind, amount: original.amount, from: original.currency, other: Math.abs(first!.amount), to: first!.currency }
  })

  const categoryKind = kind === 'income' ? 'income' : 'expense'
  const available = categories.filter((c) => c.kind === categoryKind)
  const frequent = useMemo(
    () => frequentCategories(data.operations, categories.filter((c) => !CORRECTION_CATEGORIES.includes(c.id)), categoryKind, data.plans),
    [data.operations, categories, categoryKind, data.plans])
  const [rows, setRows] = useState(() => rowsOf(operation))
  const [step, setStep] = useState<OpenStep | null>(null)
  const [error, setError] = useState('')

  const account = usable.find((a) => a.id === accountId) ?? usable[0]
  const picked = spentIn || account.currencies[0]
  // Если на счёте есть валюта суммы, списываем в ней, иначе — из первой валюты счёта.
  const debitCurrency = account.currencies.includes(debit)
    ? debit
    : account.currencies.includes(picked) ? picked : account.currencies[0]
  const from = kind === 'transfer' ? fromPocket(source) : { accountId: account.id, currency: debitCurrency }
  const to = fromPocket(target)
  const entryCurrency = kind === 'transfer' ? from.currency : picked
  const otherCurrency = kind === 'transfer' ? to.currency : from.currency
  const converting = otherCurrency !== entryCurrency
  const showOther = kind === 'transfer' || converting

  const { rates, approx, loading } = useDateRates(
    date, [entryCurrency, otherCurrency, base, ...rows.flatMap((r) => r.currency || [])], data.rates)
  const amount = evaluateAmount(amountText, entryCurrency)
  const inBase = entryCurrency !== base && amount ? convertWith(rates, amount, entryCurrency, base) : null
  // Ввод суммы — отдельный шаг на весь экран: только сумма и клавиатура. После ✓ видны остальные поля.
  const [keypad, setKeypad] = useState(!operation)
  const amountInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!keypad) return
    // Браузер ставит курсор по месту нажатия уже после фокуса, поэтому с задержкой.
    const timer = setTimeout(() => caretToEnd(amountInput.current), 50)
    return () => clearTimeout(timer)
  }, [keypad])
  const suggested = amount ? convertWith(rates, amount, entryCurrency, otherCurrency) : null
  const kept = saved && saved.kind === kind && saved.amount === amount && saved.from === entryCurrency && saved.to === otherCurrency
  const manual = otherText ?? (kept ? amountToInput(saved.other, saved.to) : null)
  const other = manual ?? (suggested === null ? '' : amountToInput(suggested, otherCurrency))

  const split = readSplit(rows, { total: amount ?? 0, currency: entryCurrency, date, rates })
  const buildParts = (total: number) => {
    const parts = rows.length > 1
      ? splitParts(split, entryCurrency, (id) => available.find((c) => c.id === id)?.name ?? REST)
      : [{ categoryId: rows[0].categoryId, amount: total }]
    // Категория другого вида остаётся после переключения «Расход — Доход»; пустая строка — «Прочее».
    return parts.map((p) => (available.some((c) => c.id === p.categoryId) ? p : { ...p, categoryId: '' }))
  }

  const changeRows = (next: typeof rows) => {
    setRows(next)
    setError('')
  }

  /** Новая сумма отменяет вторую, введённую к прежней. */
  const changeAmount = (text: string) => {
    setAmountText(text)
    setOtherText(null)
    setError('')
  }

  /** Сумма введена: считаем выражение и освобождаем место для остальных полей. */
  const accept = () => {
    if (amountText && amount === null) return setError('Проверьте сумму')
    if (amount !== null) setAmountText(amountToInput(amount, entryCurrency))
    setError('')
    setKeypad(false)
    // Без фокуса на сумме следующее нажатие на неё снова откроет клавиатуру.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      if (loading) throw new Error('Загружаю курс, повторите через секунду')
      if (!amount || amount <= 0) throw new Error('Введите сумму')
      const otherAmount = showOther ? parseAmount(other, otherCurrency) : amount
      if (!otherAmount || otherAmount <= 0) throw new Error(`Введите сумму в ${otherCurrency}`)

      const common = { id: existing?.id ?? newId(), date, note, createdAt: existing?.createdAt ?? Date.now() }
      const draft: Draft =
        kind === 'transfer'
          ? { ...common, kind, from: { ...from, amount }, to: { ...to, amount: otherAmount } }
          : {
              ...common,
              kind,
              refund,
              leg: { ...from, amount: otherAmount },
              original: converting ? { currency: entryCurrency, amount } : undefined,
              parts: buildParts(amount),
            }
      await db.saveOperation(buildOperation(draft, { base, rates, approx, previous: existing }))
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

  const debited = kind === 'transfer' || !showOther ? amount : parseAmount(other, otherCurrency)
  const payer = accounts.find((a) => a.id === from.accountId)
  const lack = kind !== 'income' && !refund && payer && debited && debited > 0
    ? shortage(payer, data.operations, { currency: from.currency, amount: debited }, existing?.id) : null
  // Только предупреждаем: доход могли ещё не записать.
  const lackNote = lack && (
    <p className="balance" role="status">
      <WarningCircleIcon className="glyph" weight="fill" aria-hidden="true" />
      <span>
        {lack.available > 0 ? `На счёте только ${formatAmount(lack.available, from.currency)}` : 'На счёте нет денег'}
        <small>После списания будет {formatAmount(lack.after, from.currency)}</small>
      </span>
    </p>
  )

  /** Вторая сумма — такая же строка, как счёт и дата: посчитана по курсу, но её можно поправить. */
  const otherSum = showOther && (
    <div className="part">
      <Pick icon={<ArrowsLeftRightIcon className="glyph" weight="bold" />}
        label={`${kind === 'expense' && !refund ? 'Списано со счёта' : 'Зачислено'}, ${otherCurrency}`}>
        <input className="plain" inputMode="decimal" value={other}
          placeholder={loading ? 'Загружаю курс…' : suggested === null && amount ? 'Нет курса, введите сумму' : '0'}
          onChange={(e) => setOtherText(e.target.value)} />
      </Pick>
      {converting && manual === null && suggested !== null && (
        <small className="muted by-rate">{approx ? 'примерный курс' : 'по курсу'}</small>
      )}
      {converting && manual !== null && (
        <button type="button" className="quiet by-rate" onClick={() => { setOtherText(null); setSaved(undefined) }}>По курсу</button>
      )}
    </div>
  )

  return (
    <form className={`entry${keypad ? ' typing' : ''}`} onSubmit={(e) => void submit(e)}
      onChange={(e) => {
        // После выбора из списка телефон оставляет на нём рамку.
        if (e.target instanceof HTMLSelectElement && matchMedia('(pointer: coarse)').matches) e.target.blur()
      }}
      onFocus={(e) => {
        const target = e.target as Element
        // Валюта суммы меняется на том же шаге, что и сумма.
        if (target.matches('input, select:not(.currency)')) setKeypad(target.classList.contains('amount-input'))
      }}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={onDone}><XIcon className="glyph" /></button>
        <div className="segmented" role="group" aria-label="Тип операции">
          {(Object.keys(KINDS) as Kind[]).map((k) => (
            <button key={k} type="button" aria-pressed={k === kind} onClick={() => { setKind(k); setOtherText(null) }}>
              {KINDS[k]}
            </button>
          ))}
        </div>
      </header>

      <div className="entry-body operation-fields">
        <AmountField ref={amountInput} text={amountText} amount={amount} autoFocus={!operation}
          currency={entryCurrency} currencyLabel="Валюта суммы"
          currencies={kind === 'transfer' ? undefined : [...new Set([...account.currencies, entryCurrency, ...COMMON_CURRENCIES])]}
          hint={inBase !== null && !(showOther && otherCurrency === base) && `≈ ${formatAmount(inBase, base)}`}
          onText={changeAmount} onCurrency={(c) => { setSpentIn(c); setDebit(''); setOtherText(null) }}
          onPress={() => setKeypad(true)}
          onEnter={() => { if (!keypad) return false; accept() }} />

        {kind === 'transfer' ? (
          <>
            <div className="route-pick">
              {pocketSelect('Откуда', source, setSource)}
              {pocketSelect('Куда', target, setTarget)}
              <button type="button" className="swap" aria-label="Поменять счета местами"
                onClick={() => { setSource(target); setTarget(source); setOtherText(null) }}>
                <ArrowsDownUpIcon className="glyph" weight="bold" />
              </button>
            </div>
            {(otherSum || lackNote) && <div className="entry-card">{lackNote}{otherSum}</div>}
          </>
        ) : (
          <div className="entry-card">
            <Pick icon={<CreditCardIcon className="glyph" weight="fill" />} label={kind === 'expense' && !refund ? 'Со счёта' : 'На счёт'}>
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
              <Pick icon={<CoinsIcon className="glyph" weight="fill" />} label={kind === 'expense' && !refund ? 'Списать из' : 'Зачислить в'}>
                <select value={from.currency} onChange={(e) => { setDebit(e.target.value); setOtherText(null) }}>
                  {account.currencies.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Pick>
            )}
            {otherSum}
            {lackNote}
            <SplitRows rows={rows} split={split} categories={categories} frequent={frequent} kind={categoryKind} total={amount}
              currency={entryCurrency} loading={loading} onChange={changeRows} onOpen={setStep} />
          </div>
        )}

        <div className="entry-card">
          <Pick icon={<CalendarBlankIcon className="glyph" weight="fill" />} label="Дата">
            <input className="plain" type="date" required max={today()} value={date}
              onChange={(e) => setDate(e.target.value)} />
          </Pick>
          <Pick icon={<NotePencilIcon className="glyph" weight="fill" />} label="Описание">
            <input className="plain" placeholder="Необязательно" value={note} onChange={(e) => setNote(e.target.value)} />
          </Pick>
          {kind === 'expense' && (
            <label className="switch refund">
              <span className="tile" aria-hidden="true"><ArrowUUpLeftIcon className="glyph" weight="bold" /></span>
              <span>Это возврат<small>Деньги вернули, расход уменьшится</small></span>
              <input type="checkbox" role="switch" checked={returned} onChange={(e) => setReturned(e.target.checked)} />
            </label>
          )}
        </div>

        {existing && (
          <div className="entry-actions">
            {existing.legs.every((l) => accounts.some((a) => a.id === l.accountId && !a.archived)) && (
              <button type="button" className="quiet" onClick={onRepeat}>Повторить</button>
            )}
            <button type="button" className="danger"
              onClick={() => confirm('Удалить операцию?') && void deleteOperation(db, existing.id).then(onDone)}>
              Удалить
            </button>
          </div>
        )}
      </div>

      {step && (
        <SplitStep open={step} rows={rows} split={split} categories={categories} kind={categoryKind}
          currency={entryCurrency} currencies={[...account.currencies, ...COMMON_CURRENCIES]}
          date={date} rates={data.rates} onChange={changeRows} onOpen={setStep} />
      )}

      <footer>
        {error && <p className="error" role="alert">{error}</p>}
        {!keypad && <button className="primary save" type="submit">Сохранить</button>}
        <Keypad open={keypad} value={amountText} onChange={changeAmount} onAccept={accept}
          onEquals={() => amount !== null && setAmountText(amountToInput(amount, entryCurrency))} />
      </footer>
    </form>
  )
}
