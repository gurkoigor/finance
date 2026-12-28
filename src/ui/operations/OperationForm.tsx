import { ArrowsDownUpIcon, ArrowsLeftRightIcon, ArrowUUpLeftIcon, CalendarBlankIcon, CoinsIcon, CreditCardIcon, FlagIcon, NotePencilIcon, WarningCircleIcon, XIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { deleteOperation, newId } from '../../db/actions'
import { db } from '../../db/db'
import { accountBalances, isRefund, shortage, totalBalance } from '../../domain/ledger'
import { evaluateAmount } from '../../domain/calc'
import { buildOperation, type Draft } from '../../domain/entry'
import { goalMark, partSaved, shortfall } from '../../domain/goals'
import { amountToInput, formatAmount, parseAmount } from '../../domain/money'
import { convertWith } from '../../domain/rates'
import { readSplit, rowsOf, splitParts } from '../../domain/splitDraft'
import type { Account, Category, Goal, Leg, Operation, RateTable } from '../../domain/types'
import { AmountField, caretToEnd } from './AmountField'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { today } from '../shared/dates'
import { FixDetail } from '../accounts/BalanceForm'
import { Keypad } from './Keypad'
import { Pick } from './Pick'
import { SplitRows, type OpenStep } from './SplitRows'
import { SplitStep } from './SplitStep'
import { shortMoney } from '../shared/shortMoney'
import { useDateRates } from '../shared/useDateRates'
import { useBackClose } from '../shared/useBackClose'
import { REST } from '../shared/CategoryIcon'

const KINDS = { expense: 'Расход', income: 'Доход', transfer: 'Перевод' } as const
type Kind = keyof typeof KINDS

export interface FormData {
  operations: Operation[]
  accounts: Account[]
  categories: Category[]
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
  const [rows, setRows] = useState(() => rowsOf(operation))
  const [goalTexts, setGoalTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries((operation?.goals ?? []).map((m) => [m.goalId, amountToInput(Math.abs(m.amount), m.currency)])))
  const goals = useLiveQuery(() => db.goals.filter((g) => !!g.part).toArray())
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

  /** Цели, которым принадлежит часть одного из счетов операции. Обмен внутри счёта цели не касается. */
  const goalsOf = (legs: Leg[]) => legs.length > 1 && legs[0].accountId === legs[1].accountId ? []
    : legs.flatMap((leg) => (goals ?? []).filter((g) => g.accountId === leg.accountId).map((goal) => ({ goal, leg })))
  /** Сколько в цели без этой операции, в валюте движения. */
  const inGoal = (goal: Goal, currency: string) => {
    const has = partSaved(goal, data.operations.filter((o) => o.id !== existing?.id), data.rates)
    return has === null ? null : convertWith(data.rates, Math.max(0, has), goal.currency, currency)
  }

  /** Сколько снимется с целей само, если свободных денег на счёте не хватит. */
  const lackOfFree = (leg: Leg, own: { goal: Goal }[]) => {
    const payer = accounts.find((a) => a.id === leg.accountId)
    if (!payer || !own.length) return null
    const rest = data.operations.filter((o) => o.id !== existing?.id)
    const { total, missing } = totalBalance(accountBalances([payer], rest), leg.currency, data.rates)
    const list = own.map(({ goal }) => ({
      goal, has: inGoal(goal, leg.currency), mark: parseAmount(goalTexts[goal.id]?.trim() || '0', leg.currency) ?? 0,
    }))
    if (missing.length || list.some((g) => g.has === null)) return null
    return shortfall(-leg.amount, total, list as { goal: Goal; has: number; mark: number }[])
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
      if (!goals) throw new Error('Загружаю цели, повторите через секунду')
      const operation = buildOperation(draft, { base, rates, approx, previous: existing })
      delete operation.goals
      const touched = goalsOf(operation.legs)
      const outgoing = operation.legs.find((l) => l.amount < 0)
      const auto = outgoing && lackOfFree(outgoing, touched.filter((t) => t.leg === outgoing))
      const marks = touched.flatMap(({ goal, leg }) => {
        const part = parseAmount(goalTexts[goal.id]?.trim() || '0', leg.currency)
        if (part === null) throw new Error(`Проверьте сумму для цели «${goal.name}»`)
        const mark = goalMark(goal, leg, part)
        const has = inGoal(goal, leg.currency)
        if (leg.amount < 0 && has !== null && part > has)
          throw new Error(`В цели «${goal.name}» только ${formatAmount(has, leg.currency)}`)
        mark.amount -= auto?.taken.find((t) => t.goal.id === goal.id)?.extra ?? 0
        return mark.amount ? [mark] : []
      })
      for (const leg of operation.legs) {
        const sum = marks.filter((m) => m.accountId === leg.accountId).reduce((all, m) => all + Math.abs(m.amount), 0)
        if (sum > Math.abs(leg.amount)) throw new Error('Для целей указано больше, чем сумма операции')
      }
      await db.saveOperation(marks.length ? { ...operation, goals: marks } : operation)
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

  const incoming = kind === 'income' || refund
  const goalRows = goalsOf(kind === 'transfer'
    ? [{ ...from, amount: -1 }, { ...to, amount: 1 }] : [{ ...from, amount: incoming ? 1 : -1 }])
    .map(({ goal, leg }) => {
      const has = leg.amount < 0 ? inGoal(goal, leg.currency) : null
      return (
        <Pick key={goal.id} icon={<FlagIcon className="glyph" weight="fill" />}
          label={`${leg.amount < 0 ? 'Взять из цели' : 'Из них на цель'} «${goal.name}», ${leg.currency}`}>
          <input className="plain" inputMode="decimal" value={goalTexts[goal.id] ?? ''}
            placeholder={has === null ? 'Необязательно' : `Есть ${shortMoney(has, leg.currency)}`}
            onChange={(e) => { setGoalTexts({ ...goalTexts, [goal.id]: e.target.value }); setError('') }} />
        </Pick>
      )
    })

  const outLeg: Leg | null = !incoming && debited && debited > 0 ? { ...from, amount: -debited } : null
  const payingGoals = outLeg
    ? goalsOf(kind === 'transfer' ? [outLeg, { ...to, amount: 1 }] : [outLeg]).filter((t) => t.leg === outLeg) : []
  const auto = outLeg && lackOfFree(outLeg, payingGoals)
  const taken = auto?.taken ?? []
  const typed = payingGoals.some(({ goal }) => parseAmount(goalTexts[goal.id]?.trim() || '0', from.currency))
  const inOut = (sum: number) => shortMoney(sum, from.currency)
  const autoNote = auto && taken.length > 0 && (
    <p className="balance" role="status">
      <WarningCircleIcon className="glyph" weight="fill" aria-hidden="true" />
      <span>
        {typed ? 'Ещё ' : ''}{inOut(taken.reduce((sum, t) => sum + t.extra, 0))} снимется
        {taken.length > 1 ? ' с целей' : ` с цели «${taken[0].goal.name}»`}
        <small>{auto.free > 0 ? `Свободно на счёте только ${inOut(auto.free)}` : 'Свободных денег на счёте нет'}</small>
        {taken.map(({ goal, extra, left }) => (
          <small key={goal.id}>
            {taken.length > 1 ? `«${goal.name}»: −${inOut(extra)}, останется ${inOut(left)}` : `В цели останется ${inOut(left)}`}
          </small>
        ))}
        {payingGoals.length > 1 && <small>Чтобы снять с других целей, впишите суммы выше</small>}
      </span>
    </p>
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
            {(otherSum || lackNote || goalRows.length > 0) && <div className="entry-card">{lackNote}{otherSum}{goalRows}{autoNote}</div>}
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
            {goalRows}
            {autoNote}
            <SplitRows rows={rows} split={split} categories={categories} kind={categoryKind} total={amount}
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
