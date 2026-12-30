import { ArrowsDownUpIcon, ArrowsLeftRightIcon, ArrowUUpLeftIcon, CalendarBlankIcon, ClockIcon, CoinsIcon, FlagIcon, HouseLineIcon, NotePencilIcon, ReceiptIcon, WarningCircleIcon, XIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { deleteOperation, newId, saveWithFee } from '../../db/actions'
import { db } from '../../db/db'
import { groupOf } from '../../domain/accountGroups'
import { GroupIcon } from '../accounts/groups'
import { lastRoute } from '../../domain/history'
import { accountBalances, withheldFee, isRefund, shortage, totalBalance } from '../../domain/ledger'
import { evaluateAmount } from '../../domain/calc'
import { buildOperation, type Draft } from '../../domain/entry'
import { goalMark, hasPartOf, partSaved, shortfall, sourcesOf } from '../../domain/goals'
import { amountToInput, formatAmount, parseAmount } from '../../domain/money'
import { convertWith } from '../../domain/rates'
import { readSplit, rowsOf, splitParts } from '../../domain/splitDraft'
import type { Account, Category, Goal, GoalMark, Leg, Operation, RateTable } from '../../domain/types'
import { AmountField, caretToEnd } from './AmountField'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { dayTitle, today } from '../shared/dates'
import { FixDetail } from '../accounts/WorthForm'
import { Keypad } from './Keypad'
import { Pick } from './Pick'
import { SplitRows, type OpenStep } from './SplitRows'
import { SplitStep } from './SplitStep'
import { OperationView } from './OperationView'
import { useViewer } from '../shared/viewer'
import { exchangeRate, plainMoney, shortMoney, signOf } from '../shared/shortMoney'
import { useDateRates } from '../shared/useDateRates'
import { useLeave } from '../shared/useLeave'
import { useSheet } from '../shared/useSheet'
import { CategoryIcon, iconOf, REST } from '../shared/CategoryIcon'

const KINDS = { expense: 'Расход', income: 'Доход', transfer: 'Перевод' } as const
type Kind = keyof typeof KINDS

export interface FormData {
  operations: Operation[]
  /** С будущей датой: в остатках их пока нет. */
  planned?: Operation[]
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

/** Как взяли комиссию при обмене: сверх суммы, из отправленного или из полученного. */
type FeeWay = 'top' | 'sent' | 'got'

/** Пометка цели в форме: у цели из нескольких счетов в одном переводе их может быть две. */
const markKey = (goalId: string, accountId: string) => `${goalId}|${accountId}`

/** Форма операции; «Повторить» открывает её заново с теми же полями и сегодняшней датой. */
export function OperationForm(props: Props) {
  const viewer = useViewer()
  const [copying, setCopying] = useState(false)
  // Комиссия открывается вместе со своим переводом.
  const parent = props.operation?.feeOf
  const operation = (parent && [...props.operations, ...(props.planned ?? [])].find((o) => o.id === parent)) || props.operation
  if (operation?.kind === 'fix')
    return <FixDetail operation={operation} account={props.accounts.find((a) => a.id === operation.legs[0].accountId)} onDone={props.onDone} />
  if (viewer) return operation ? (
    <OperationView {...props} operation={operation}
      fee={[...props.operations, ...(props.planned ?? [])].find((o) => o.feeOf === operation.id)} />
  ) : null
  return <OperationFields key={String(copying)} {...props} operation={operation} copying={copying} onRepeat={() => setCopying(true)} />
}

function OperationFields({ operation, copying, onDone, onRepeat, ...data }: Props & { copying: boolean; onRepeat: () => void }) {
  /** Что правим; у новой операции и у копии этого нет. */
  const existing = copying ? undefined : operation
  const { accounts, categories, base } = data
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
  // Новый перевод чаще всего повторяет путь прошлого.
  const [route] = useState(() => (operation ? undefined : lastRoute(data.operations, accounts)))
  const [start, end] = operation ? [first, second] : route ?? []
  const [source, setSource] = useState(start ? pocket(start.accountId, start.currency) : options[0].value)
  const [target, setTarget] = useState(end ? pocket(end.accountId, end.currency) : (options[1] ?? options[0]).value)
  // Для расхода и дохода счёт и валюта суммы выбираются отдельно.
  const usable = accounts.filter((a) => !a.archived || a.id === first?.accountId)
  const [accountId, setAccountId] = useState(first?.accountId ?? data.lastAccountId ?? usable[0].id)
  // Пустая строка — значение по умолчанию для выбранного счёта.
  const [spentIn, setSpentIn] = useState(operation?.original?.currency ?? first?.currency ?? '')
  const [debit, setDebit] = useState(first?.currency ?? '')
  const oldFee = [...data.operations, ...(data.planned ?? [])].find((o) => o.feeOf && o.feeOf === operation?.id)
  // Удержанная комиссия хранится отдельным расходом, а показывается, как вводили: ушло 1000, пришло 995.
  const oldInside = (isTransfer && oldFee?.withheld) || 0
  const exchanged = isTransfer && first!.currency !== second!.currency
  const oldGot = exchanged && oldFee?.legs[0].currency === second!.currency ? oldInside : 0
  const oldWithheld = oldInside - oldGot
  const [amountText, setAmountText] = useState(() => {
    if (operation?.original) return amountToInput(operation.original.amount, operation.original.currency)
    return first ? amountToInput(Math.abs(first.amount) + oldWithheld, first.currency) : ''
  })
  // null — вторая сумма считается по курсу, пока её не поправили руками.
  const [otherText, setOtherText] = useState<string | null>(null)
  /** Записанная вторая сумма: остаётся, пока не тронули сумму и валюты. */
  const [saved, setSaved] = useState(() => {
    // Для копии вторая сумма считается по сегодняшнему курсу.
    if (copying && (exchanged || !oldWithheld)) return
    if (isTransfer) return { kind, amount: oldWithheld - first!.amount, from: first!.currency, other: second!.amount - oldGot, to: second!.currency }
    const original = operation?.original
    return original && { kind, amount: original.amount, from: original.currency, other: Math.abs(first!.amount), to: first!.currency }
  })

  const categoryKind = kind === 'income' ? 'income' : 'expense'
  const available = categories.filter((c) => c.kind === categoryKind)
  const [rows, setRows] = useState(() => rowsOf(operation))
  const [goalTexts, setGoalTexts] = useState<Record<string, string>>(() => {
    const extra = (m: GoalMark) => (oldWithheld && m.amount < 0
      ? (oldFee?.goals ?? []).filter((g) => g.goalId === m.goalId && g.accountId === m.accountId).reduce((sum, g) => sum + g.amount, 0) : 0)
    return Object.fromEntries((operation?.goals ?? []).map((m) =>
      [markKey(m.goalId, m.accountId), amountToInput(Math.abs(m.amount + extra(m)), m.currency)]))
  })
  const goals = useLiveQuery(() => db.goals.filter((g) => sourcesOf(g).some((s) => s.part)).toArray())
  // null — комиссию не вписывали: в одной валюте подставляется разница между «ушло» и «пришло».
  const [feeText, setFeeText] = useState<string | null>(() => {
    const total = oldFee ? -oldFee.legs[0].amount : 0
    return total && (exchanged || total !== oldWithheld) ? amountToInput(total, oldFee!.legs[0].currency) : null
  })
  const [way, setWay] = useState<FeeWay>(!exchanged || !oldFee || oldGot ? 'got' : oldWithheld ? 'sent' : 'top')
  const [feeCategory, setFeeCategory] = useState(oldFee?.parts[0].categoryId ?? '')
  const [property, setProperty] = useState(operation?.property ?? '')
  const properties = accounts.filter((a) => a.id === property || (groupOf(a) === 'property' && !a.archived))
  const [step, setStep] = useState<OpenStep | null>(null)
  const [error, setError] = useState('')
  const typedIn = [amountText, otherText, note, rows, goalTexts, feeText]
  // В новой операции выбор счёта или даты терять не жалко, а в записанной важна любая правка.
  const close = useLeave(existing ? [...typedIn, kind, returned, date, source, target, accountId, spentIn, debit, way, feeCategory, property] : typedIn, onDone)
  const sheet = useSheet(close, existing ? 'Операция' : 'Новая операция')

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
  // При обмене меньшая сумма — это другой курс, а не комиссия: её вписывают сами и говорят, откуда взяли.
  const feeWay: FeeWay = kind === 'transfer' && converting ? way : 'top'
  const feeCurrency = feeWay === 'got' ? to.currency : from.currency
  /** Вписанная комиссия; null — введено не число. */
  const parsedFee = kind !== 'transfer' || !feeText?.trim() ? 0 : parseAmount(feeText, feeCurrency)
  const typedFee = parsedFee !== null && parsedFee < 0 ? null : parsedFee
  const takenFrom = (side: FeeWay) => (feeWay === side ? typedFee ?? 0 : 0)
  const byRate = amount && amount > takenFrom('sent') ? convertWith(rates, amount - takenFrom('sent'), entryCurrency, otherCurrency) : null
  const suggested = byRate !== null && byRate > takenFrom('got') ? byRate - takenFrom('got') : null
  const kept = saved && saved.kind === kind && saved.amount === amount && saved.from === entryCurrency && saved.to === otherCurrency
  const manual = otherText ?? (kept ? amountToInput(saved.other, saved.to) : null)
  const other = manual ?? (suggested === null ? '' : amountToInput(suggested, otherCurrency))

  const split = readSplit(rows, { total: amount ?? 0, currency: entryCurrency, date, rates })
  const buildParts = () => {
    const parts = splitParts(split, entryCurrency, (id) => available.find((c) => c.id === id)?.name ?? REST)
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
    : legs.flatMap((leg) => (goals ?? []).filter((g) => hasPartOf(g, leg.accountId)).map((goal) => ({ goal, leg })))
  /** Операции без той, что правится, и без её комиссии. */
  const others = existing ? data.operations.filter((o) => o.id !== existing.id && o.feeOf !== existing.id) : data.operations
  /** Сколько в цели без этой операции, в валюте движения. */
  const inGoal = (goal: Goal, { accountId, currency }: Leg) => {
    const has = partSaved(goal, others, data.rates, accountId)
    return has === null ? null : convertWith(data.rates, Math.max(0, has), goal.currency, currency)
  }

  /** Пришло меньше, чем ушло: разница — комиссия из самого перевода. */
  const withheld = kind !== 'transfer' ? 0 : converting ? takenFrom('sent')
    : withheldFee({ currency: from.currency, amount }, { currency: to.currency, amount: parseAmount(other, to.currency) })
  /** Сам перевод, без удержанного. */
  const sent = (amount ?? 0) - withheld
  // В одной валюте вписана вся комиссия: сверх суммы — то, чего нет в разнице.
  const onTop = converting ? takenFrom('top') : Math.max(0, (typedFee ?? 0) - withheld)
  /** Комиссия со счёта списания. */
  const fee = onTop + withheld
  /** Комиссия из полученного: обмен прошёл на большую сумму, а разницу забрали со счёта зачисления. */
  const gotFee = takenFrom('got')
  /**
   * Сумма для цели: введённая, а в новом переводе между счетами одной цели — весь перевод:
   * деньги остаются в цели, меняется только счёт.
   */
  const goalText = (goal: Goal, leg: Leg) => {
    const typed = goalTexts[markKey(goal.id, leg.accountId)]
    if (typed !== undefined || operation || kind !== 'transfer' || !amount) return typed ?? ''
    if (![from, to].every((side) => sourcesOf(goal).some((s) => s.accountId === side.accountId))) return ''
    const has = hasPartOf(goal, from.accountId) ? inGoal(goal, { ...from, amount: 0 }) : sent
    const moved = Math.min(sent, has ?? 0)
    const sum = leg.amount < 0 ? moved : Math.round(((parseAmount(other, otherCurrency) ?? 0) * moved) / sent)
    return sum > 0 ? amountToInput(sum, leg.currency) : ''
  }
  const markOf = (goal: Goal, leg: Leg) => parseAmount(goalText(goal, leg).trim() || '0', leg.currency)

  /** До будущей даты остатки ещё изменятся, поэтому о нехватке денег пока судить рано. */
  const later = date > today()

  /** Сколько снимется с целей само, если свободных денег на счёте не хватит. */
  const lackOfFree = (leg: Leg, own: { goal: Goal }[]) => {
    if (later) return null
    const payer = accounts.find((a) => a.id === leg.accountId)
    if (!payer || !own.length) return null
    const { total, missing } = totalBalance(accountBalances([payer], others), leg.currency, data.rates)
    const list = own.map(({ goal }) => ({
      goal, has: inGoal(goal, leg), mark: markOf(goal, leg) ?? 0,
    }))
    if (missing.length || list.some((g) => g.has === null)) return null
    return shortfall(fee - leg.amount, total, list as { goal: Goal; has: number; mark: number }[])
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      if (loading) throw new Error('Загружаю курс, повторите через секунду')
      if (!amount || amount <= 0) throw new Error('Введите сумму')
      if (typedFee === null) throw new Error('Проверьте сумму комиссии')
      if (!converting && typedFee && typedFee < withheld)
        throw new Error(`Пришло на ${formatAmount(withheld, from.currency)} меньше, чем ушло: комиссия не может быть меньше`)
      if (kind === 'transfer' && sent <= 0) throw new Error('Комиссия больше суммы перевода')
      const otherAmount = showOther ? parseAmount(other, otherCurrency) : amount
      if (!otherAmount || otherAmount <= 0) throw new Error(`Введите сумму в ${otherCurrency}`)

      const common = { id: existing?.id ?? newId(), date, note, createdAt: existing?.createdAt ?? Date.now() }
      const draft: Draft =
        kind === 'transfer'
          ? { ...common, kind, from: { ...from, amount: sent }, to: { ...to, amount: otherAmount + gotFee } }
          : {
              ...common,
              kind,
              refund,
              leg: { ...from, amount: otherAmount },
              original: converting ? { currency: entryCurrency, amount } : undefined,
              parts: buildParts(),
            }
      if (!goals) throw new Error('Загружаю цели, повторите через секунду')
      const operation = buildOperation(draft, { base, rates, approx, previous: existing })
      delete operation.goals
      // У расхода с самого счёта «Квартира» пометка лишняя: он и так её.
      if (kind !== 'transfer' && property && property !== from.accountId) operation.property = property
      const touched = goalsOf(operation.legs)
      const outgoing = operation.legs.find((l) => l.amount < 0)
      const auto = outgoing && lackOfFree(outgoing, touched.filter((t) => t.leg === outgoing))
      // Комиссию тоже могло быть нечем оплатить, кроме денег цели: эта доля помечается у самой комиссии.
      const feeMarks: GoalMark[] = []
      const typedOut = touched.reduce((sum, t) => sum + (t.leg === outgoing ? markOf(t.goal, t.leg) ?? 0 : 0), 0)
      const debit = outgoing ? -outgoing.amount : 0
      if (typedOut > debit + withheld) throw new Error('Для целей указано больше, чем сумма операции')
      let room = Math.max(0, debit - typedOut)
      // Из цели взяли всю сумму вместе с удержанным: лишнее для самого перевода помечается у комиссии.
      let over = Math.max(0, typedOut - debit)
      const marks = touched.flatMap(({ goal, leg }) => {
        const part = markOf(goal, leg)
        if (part === null) throw new Error(`Проверьте сумму для цели «${goal.name}»`)
        const toFee = leg === outgoing ? Math.min(over, part) : 0
        over -= toFee
        const mark = goalMark(goal, leg, part - toFee)
        const has = inGoal(goal, leg)
        if (!later && leg.amount < 0 && has !== null && part > has)
          throw new Error(`В цели «${goal.name}» только ${shortMoney(has, leg.currency)}`)
        const extra = leg === outgoing ? auto?.taken.find((t) => t.goal.id === goal.id)?.extra ?? 0 : 0
        const here = Math.max(0, Math.min(extra, room))
        room -= here
        mark.amount -= here
        if (extra - here + toFee > 0) feeMarks.push({ ...mark, amount: here - extra - toFee })
        return mark.amount ? [mark] : []
      })
      for (const leg of operation.legs) {
        const sum = marks.filter((m) => m.accountId === leg.accountId).reduce((all, m) => all + Math.abs(m.amount), 0)
        if (sum > Math.abs(leg.amount) - (leg.amount > 0 ? gotFee : 0)) throw new Error('Для целей указано больше, чем сумма операции')
      }
      const feeLeg = gotFee ? { ...to, amount: gotFee } : { ...from, amount: fee }
      const feeOperation = feeLeg.amount ? buildOperation({
        id: common.id, date, createdAt: common.createdAt - 1, kind: 'expense',
        note: from.accountId === to.accountId ? 'Комиссия за обмен' : 'Комиссия за перевод',
        leg: feeLeg, parts: [{ categoryId: feeCategory, amount: feeLeg.amount }],
      }, { base, rates, approx, previous: existing && oldFee }) : undefined
      if (feeOperation) {
        if (withheld || gotFee) feeOperation.withheld = withheld || gotFee
        else delete feeOperation.withheld
      }
      await saveWithFee(db, marks.length ? { ...operation, goals: marks } : operation,
        feeOperation && feeMarks.length ? { ...feeOperation, goals: feeMarks } : feeOperation)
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

  const debited = kind === 'transfer' ? sent : !showOther ? amount : parseAmount(other, otherCurrency)
  const payer = accounts.find((a) => a.id === from.accountId)
  const lack = !later && kind !== 'income' && !refund && payer && debited && debited > 0
    ? shortage(payer, data.operations, { currency: from.currency, amount: debited + fee }, existing?.id) : null
  // Только предупреждаем: доход могли ещё не записать.
  const lackNote = lack && (
    <p className="balance" role="status">
      <WarningCircleIcon className="glyph" weight="fill" aria-hidden="true" />
      <span>
        {lack.available > 0 ? `На счёте только ${shortMoney(lack.available, from.currency)}` : 'На счёте нет денег'}
        <small>После списания будет {shortMoney(lack.after, from.currency)}</small>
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
      const has = leg.amount < 0 ? inGoal(goal, leg) : null
      return (
        <Pick key={markKey(goal.id, leg.accountId)} icon={<FlagIcon className="glyph" weight="fill" />}
          label={`${leg.amount < 0 ? 'Взять из цели' : 'Из них на цель'} «${goal.name}», ${leg.currency}`}>
          <input className="plain" inputMode="decimal" value={goalText(goal, leg)}
            placeholder={has === null ? 'Необязательно' : `Есть ${shortMoney(has, leg.currency)}`}
            onChange={(e) => { setGoalTexts({ ...goalTexts, [markKey(goal.id, leg.accountId)]: e.target.value }); setError('') }} />
        </Pick>
      )
    })

  const received = parseAmount(other, to.currency) ?? 0
  const course = converting ? exchangeRate(sent, from.currency, received + gotFee, to.currency) : null
  const anyFee = fee > 0 || gotFee > 0
  const feeRows = (
    <>
      <div className="part">
        <Pick icon={<ReceiptIcon className="glyph" weight="fill" />} label={converting ? 'Комиссия' : `Комиссия, ${feeCurrency}`}>
          <input className="plain" inputMode="decimal" placeholder="Необязательно"
            value={feeText ?? (!converting && withheld ? amountToInput(withheld, from.currency) : '')}
            onBlur={() => { if (!feeText?.trim()) setFeeText(null) }}
            onChange={(e) => { setFeeText(e.target.value); setError('') }} />
        </Pick>
        {anyFee && (converting ? (
          <select className="fee-way" aria-label="Откуда взяли комиссию" value={way} onChange={(e) => setWay(e.target.value as FeeWay)}>
            <option value="got">из зачисленного, {signOf(to.currency)}</option>
            <option value="sent">из отправленного, {signOf(from.currency)}</option>
            <option value="top">сверх суммы, {signOf(from.currency)}</option>
          </select>
        ) : (
          <small className="muted by-rate">{!withheld ? 'сверх суммы' : onTop ? `${plainMoney(onTop, from.currency)} сверх` : 'из перевода'}</small>
        ))}
      </div>
      {anyFee && (
        <Pick icon={<CategoryIcon name={iconOf(categories.find((c) => c.id === feeCategory))} />} label="Категория комиссии">
          <select value={feeCategory} onChange={(e) => setFeeCategory(e.target.value)}>
            <option value="">{REST}</option>
            {categories.filter((c) => c.kind === 'expense').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Pick>
      )}
      {received > 0 && sent > 0 && (course || anyFee) && (
        <dl className="legend transfer-sum" role="status">
          <div><dt>Спишется</dt><dd>{plainMoney(sent + fee, from.currency)}</dd></div>
          {course ? <div><dt>Курс за {course[0]}</dt><dd>{course[1]}</dd></div>
            : <div><dt>Комиссия</dt><dd>{plainMoney(fee, from.currency)}</dd></div>}
          <div><dt>Придёт</dt><dd>{plainMoney(received, to.currency)}</dd></div>
        </dl>
      )}
    </>
  )

  const outLeg: Leg | null = !incoming && debited && debited > 0 ? { ...from, amount: -debited } : null
  const payingGoals = outLeg
    ? goalsOf(kind === 'transfer' ? [outLeg, { ...to, amount: 1 }] : [outLeg]).filter((t) => t.leg === outLeg) : []
  const auto = outLeg && lackOfFree(outLeg, payingGoals)
  const taken = auto?.taken ?? []
  const typed = payingGoals.some(({ goal, leg }) => markOf(goal, leg))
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
    <form {...sheet} className={`entry${keypad ? ' typing' : ''}`} onSubmit={(e) => void submit(e)}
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
        <button type="button" className="close" aria-label="Закрыть" onClick={close}><XIcon className="glyph" /></button>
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
            <div className="entry-card">{lackNote}{otherSum}{feeRows}{goalRows}{autoNote}</div>
          </>
        ) : (
          <div className="entry-card">
            <Pick icon={<GroupIcon group={groupOf(account)} />} label={kind === 'expense' && !refund ? 'Со счёта' : 'На счёт'}>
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
            <input className="plain" type="date" required max={`${Number(today().slice(0, 4)) + 1}-12-31`} value={date}
              onChange={(e) => setDate(e.target.value)} />
          </Pick>
          {later && (
            <p className="balance" role="status">
              <ClockIcon className="glyph" weight="fill" aria-hidden="true" />
              <span>Учтётся {dayTitle(date)}<small>До этого дня в балансе и отчётах её не будет</small></span>
            </p>
          )}
          <Pick icon={<NotePencilIcon className="glyph" weight="fill" />} label="Описание">
            <input className="plain" placeholder="Необязательно" value={note} onChange={(e) => setNote(e.target.value)} />
          </Pick>
          {kind !== 'transfer' && properties.some((a) => a.id !== from.accountId) && (
            <Pick icon={<HouseLineIcon className="glyph" weight="fill" />} label="Относится к">
              <select value={property} onChange={(e) => setProperty(e.target.value)}>
                <option value="">Не указано</option>
                {properties.filter((a) => a.id !== from.accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Pick>
          )}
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
