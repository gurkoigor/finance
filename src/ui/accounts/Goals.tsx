import { ChartLineUpIcon, CheckCircleIcon, XIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ElementType, type FormEvent } from 'react'
import { deleteGoal, newId, saveGoal, setGoalAhead } from '../../db/actions'
import { db } from '../../db/db'
import { groupOf } from '../../domain/accountGroups'
import { byDeadline, goalProgress, markedFor, partSaved, queueOf, sourcesOf, withAll, withSources } from '../../domain/goals'
import { paidBalances, potentialBalances } from '../../domain/ledger'
import { amountToInput, parseAmount } from '../../domain/money'
import type { Account, Goal, GoalSource, Operation, RateTable } from '../../domain/types'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { formatMonth, thisMonth } from '../shared/dates'
import { aboutMoney, wholeMoney } from '../shared/shortMoney'
import { useViewer } from '../shared/viewer'
import { PlusButton } from '../shared/PlusButton'
import { useLeave } from '../shared/useLeave'
import { useSheet } from '../shared/useSheet'
import { HUES } from './groups'

interface Data {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
}

/** Карточки целей: сколько накоплено из скольки и сколько откладывать в месяц. */
function GoalList({ goals, accounts, operations, base, rates, potential, onOpen }: Data & {
  goals: Goal[]
  /** Счета, как если бы инвестиции вывели сейчас: по текущей стоимости за вычетом налога. */
  potential: ReturnType<typeof potentialBalances>
  onOpen: (goal: Goal) => void
}) {
  const balances = paidBalances(accounts, operations)
  const month = thisMonth()

  const viewer = useViewer()
  const Card: ElementType = viewer ? 'div' : 'button'
  return (
    <ul className="full goals">
      {[...goals].sort(byDeadline).map((goal) => {
        const fact = goalProgress(goal, balances, rates, month, goals, operations)
        const ahead = goalProgress(goal, potential.balances, rates, month, goals, operations, potential)
        // Выбирать есть из чего, только когда среди счетов цели есть инвестиционный.
        const invests = fact.shares.some((s) => accounts.some((a) => a.id === s.accountId && !a.archived && groupOf(a) === 'invest'))
        const p = invests && goal.ahead ? ahead : fact
        const money = (amount: number) => wholeMoney(amount, goal.currency)
        // Цель в другой валюте: рядом — примерно в основной.
        const about = (amount: number | null) => aboutMoney(amount, goal.currency, base, rates)
        const accountOf = (id: string) => accounts.find((a) => a.id === id)
        const nameOf = (id: string) => accountOf(id)?.name ?? '—'
        const queues = p.shares.filter((s) => !s.part).map((s) => queueOf(goal, goals, s.accountId)).filter((q) => q.length > 1)
        const before = queues.map((q) => q[q.indexOf(goal) - 1]).find(Boolean)
        /** Счёт не пуст, но его целиком забрала цель, которая раньше в очереди. */
        const takenBy = (accountId: string) => {
          const first = queueOf(goal, goals, accountId)[0]
          if (first.id === goal.id) return undefined
          const own = goalProgress(first, balances, rates, month, goals, operations).shares
          return (own.find((s) => s.accountId === accountId)?.amount ?? 0) > 0 ? first : undefined
        }
        const when = [
          goal.deadline && (p.overdue ? `срок прошёл, ${formatMonth(goal.deadline).toLowerCase()}` : formatMonth(goal.deadline).toLowerCase()),
          queues.length > 0 && (before ? `после цели «${before.name}»` : 'первая в очереди'),
        ].filter(Boolean).join(', ')
        // Полоска сложена из счетов. Накоплено больше цели — делим её между ними целиком.
        const parts = p.shares.length ? p.shares : [{ accountId: '', amount: p.saved }]
        const whole = Math.max(goal.target, parts.reduce((sum, s) => sum + Math.max(0, s.amount ?? 0), 0))
        const hueOf = (id: string) => (accountOf(id) ? HUES[groupOf(accountOf(id)!)] : 'green')
        return (
          <li key={goal.id} className={`goal-card${invests ? (goal.ahead ? ' invests ahead' : ' invests') : ''}`}>
            <Card {...(viewer ? {} : { type: 'button', onClick: () => onOpen(goal) })} className="goal-open">
              <span className="goal-top">
                <strong>{goal.name}</strong>
                {/* Отметка — только за настоящие деньги, не за предполагаемые. */}
                {fact.done && p.done && <CheckCircleIcon className="glyph plus" weight="fill" role="img" aria-label="Цель достигнута" />}
              </span>
              <span className="goal-sum">
                <strong>{p.saved === null ? 'нет курса' : money(p.saved)}</strong>
                <span className="muted">из {money(goal.target)}</span>
              </span>
              {about(p.saved) && <small className="muted">{about(p.saved)} из {about(goal.target).slice(2)}</small>}
              <span className="goal-bar" aria-hidden="true">
                {parts.filter((s) => (s.amount ?? 0) > 0).map((s) => (
                  <i key={s.accountId} data-hue={hueOf(s.accountId)} style={{ width: `${(s.amount! / whole) * 100}%` }} />
                ))}
              </span>
              {p.shares.length > 0 && (
                <span className="goal-accounts">
                  {p.shares.map((s) => (
                    <span key={s.accountId}>
                      <i data-hue={hueOf(s.accountId)} aria-hidden="true" />
                      {nameOf(s.accountId)}
                      {!s.part && s.amount === 0 && takenBy(s.accountId)
                        ? <span className="muted">весь в цели «{takenBy(s.accountId)!.name}»</span>
                        : p.shares.length > 1 && <span className="muted">{s.amount === null ? 'нет курса' : money(s.amount)}</span>}
                      {p.shares.length === 1 && s.part && <span className="muted">часть счёта</span>}
                    </span>
                  ))}
                </span>
              )}
              {p.shares.filter((s) => s.short).map((s) => (
                <small className="error" key={s.accountId}>На счёте «{nameOf(s.accountId)}» меньше, чем отложено на цели</small>
              ))}
              {(!p.done || when) && (
                <span className="goal-plan">
                  {!p.done && (p.perMonth !== null
                    ? <span>по {money(p.perMonth)} в месяц{about(p.perMonth) && <span className="muted"> {about(p.perMonth)}</span>}</span>
                    : p.saved !== null && <span>осталось {money(p.left)}{about(p.left) && <span className="muted"> {about(p.left)}</span>}</span>)}
                  {when && <span className={p.overdue ? 'error' : 'muted'}>{when}</span>}
                </span>
              )}
            </Card>
            {/* «Часть счёта» без суммы: деньги на счёте есть, а в цели ноль. */}
            {!viewer && fact.shares.filter((s) => s.part && s.amount === 0).map((s) => (
              <button type="button" className="quiet take-all" key={s.accountId} onClick={() => void saveGoal(db, withAll(goal, s.accountId))}>
                Засчитать весь счёт «{nameOf(s.accountId)}»
              </button>
            ))}
            {invests && (!viewer || goal.ahead) && (
              <button type="button" className="goal-mode" disabled={viewer} aria-pressed={!!goal.ahead} aria-label={`Потенциал цели «${goal.name}»`}
                onClick={() => void setGoalAhead(db, goal.id, !goal.ahead)}>
                <ChartLineUpIcon className="glyph" weight="bold" aria-hidden="true" />
                {goal.ahead && 'Потенциал'}
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

interface SourceRow { accountId: string; part: boolean; text: string }

function GoalForm({ goal, goals, accounts, operations, base, rates, onDone }: Data & {
  goal?: Goal
  goals: Goal[]
  onDone: () => void
}) {
  const [name, setName] = useState(goal?.name ?? '')
  const [currency, setCurrency] = useState(goal?.currency ?? base)
  const [target, setTarget] = useState(goal ? amountToInput(goal.target, goal.currency) : '')
  const [saved, setSaved] = useState(goal?.saved && !goal.accountId ? amountToInput(goal.saved, goal.currency) : '')
  // У части счёта человек видит всё отложенное вместе с пометками в операциях.
  const [initial] = useState(() => (goal ? sourcesOf(goal) : []).map((s): SourceRow => {
    const sum = s.part ? partSaved(goal!, operations, rates, s.accountId) ?? s.saved : 0
    return { accountId: s.accountId, part: !!s.part, text: sum ? amountToInput(sum, goal!.currency) : '' }
  }))
  const [sources, setSources] = useState(initial)
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const [adding, setAdding] = useState(false)
  const goalSum = target.trim() ? parseAmount(target, currency) : null
  const [error, setError] = useState('')
  const close = useLeave([name, currency, target, saved, sources, deadline], onDone)
  const sheet = useSheet(close, goal ? 'Цель' : 'Новая цель')
  const wholes = new Set(sources.filter((s) => !s.part).map((s) => s.accountId))
  const neighbours = goals.filter((g) => g.id !== goal?.id && sourcesOf(g).some((s) => !s.part && wholes.has(s.accountId)))
  const change = (index: number, next: Partial<SourceRow>) => {
    setSources(sources.map((s, i) => (i === index ? { ...s, ...next } : s)))
    setError('')
  }
  /** Счета, которых в цели ещё нет. */
  const free = (own?: string) => accounts.filter((a) =>
    a.id === own || (!sources.some((s) => s.accountId === a.id) && (!a.archived || initial.some((s) => s.accountId === a.id))))
  const pickSource = (index: number, id: string) => {
    if (!id) return setSources(sources.filter((_, i) => i !== index))
    // Весь счёт — у любого вида: с частью, где сумму не вписали, цель молча показывала бы ноль.
    const row = { accountId: id, part: false, text: '' }
    setSources(index < sources.length ? sources.map((s, i) => (i === index ? row : s)) : [...sources, row])
    setError('')
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const amount = parseAmount(target, currency)
    const have = saved.trim() ? parseAmount(saved, currency) : 0
    if (!amount) return setError('Введите сумму цели')
    if (have === null || have < 0) return setError('Неверная сумма «Уже отложено»')
    const plain: Goal = {
      id: goal?.id ?? newId(), name, currency, target: amount, saved: have,
      deadline: deadline || undefined,
      order: goal?.order ?? Date.now(),
      ...(goal?.ahead ? { ahead: true } : {}),
    }
    try {
      const next = withSources(plain, sources.map(({ accountId, part, text }): GoalSource => {
        if (!part) return { accountId, saved: 0 }
        // Помеченное в операциях уже посчитано, отдельно хранится только остальное.
        const old = goal && sourcesOf(goal).find((s) => s.accountId === accountId)
        if (old?.part && goal?.currency === currency && initial.some((s) => s.accountId === accountId && s.text === text)) return old
        const sum = text.trim() ? parseAmount(text, currency) : 0
        if (sum === null || sum < 0) throw new Error('Неверная сумма «Уже отложено»')
        return { accountId, part, saved: sum - (markedFor(plain, operations, rates, accountId) ?? 0) }
      }))
      await saveGoal(db, next)
      onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const remove = async () => {
    if (!confirm(`Удалить цель «${goal!.name}»? Счета и операции не изменятся.`)) return
    await deleteGoal(db, goal!.id)
    onDone()
  }

  return (
    <form {...sheet} className="entry" onSubmit={(e) => void submit(e)}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={close}><XIcon className="glyph" /></button>
        <strong>{goal ? 'Цель' : 'Новая цель'}</strong>
      </header>
      <div className="entry-body goal-fields">
        <label>Название<input value={name} placeholder="Отпуск, подушка, машина" onChange={(e) => setName(e.target.value)} /></label>
        <label>Сколько нужно
          <span className="filters">
            <input inputMode="decimal" placeholder="0" value={target} onChange={(e) => setTarget(e.target.value)} />
            <select aria-label="Валюта цели" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {[...new Set([currency, base, ...COMMON_CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
            </select>
          </span>
          {!!goalSum && aboutMoney(goalSum, currency, base, rates)}
        </label>
        <label>Срок (можно не указывать)
          <input type="month" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
        {(sources.length ? sources : [null]).map((source, i) => (
          <div className="goal-source" key={i}>
            <label>{i ? 'И ещё на счёте' : 'Где копится'}
              <select value={source?.accountId ?? ''} onChange={(e) => pickSource(i, e.target.value)}>
                <option value="">{sources.length > 1 ? 'Убрать этот счёт' : 'Вношу сумму вручную'}</option>
                {free(source?.accountId).map((a) => <option key={a.id} value={a.id}>Счёт «{a.name}»</option>)}
              </select>
            </label>
            {source && (
              <div className="segmented two" role="group" aria-label="Сколько со счёта идёт на цель">
                <button type="button" aria-pressed={!source.part} onClick={() => change(i, { part: false })}>Весь счёт</button>
                <button type="button" aria-pressed={source.part} onClick={() => change(i, { part: true })}>Часть счёта</button>
              </div>
            )}
            {source?.part && (
              <label>Уже отложено на нём
                <input inputMode="decimal" placeholder="0" value={source.text} onChange={(e) => change(i, { text: e.target.value })} />
                {!source.text.trim() && 'Пока 0: впишите, сколько на счёте уже отложено на эту цель'}
              </label>
            )}
          </div>
        ))}
        {adding && (
          <label>И ещё на счёте
            <select autoFocus value="" onChange={(e) => { pickSource(sources.length, e.target.value); setAdding(false) }}>
              <option value="">Выберите счёт</option>
              {free().map((a) => <option key={a.id} value={a.id}>Счёт «{a.name}»</option>)}
            </select>
          </label>
        )}
        {sources.length > 0 && !adding && free().length > 0 && (
          <button type="button" className="quiet add-source" onClick={() => setAdding(true)}>Добавить ещё счёт</button>
        )}
        {neighbours.length > 0 && (
          <p className="muted">
            Счёт общий с {neighbours.map((g) => `«${g.name}»`).join(', ')}: сначала деньги идут в цель с более ранним сроком.
            Чтобы разделить их, выберите «Часть счёта» и впишите сумму.
          </p>
        )}
        {!sources.length && (
          <label>Уже отложено<input inputMode="decimal" placeholder="0" value={saved} onChange={(e) => setSaved(e.target.value)} /></label>
        )}
        {sources.some((s) => s.part) && (
          <p className="muted">Когда деньги приходят на такой счёт или уходят с него, в операции можно указать, сколько из них относится к цели.</p>
        )}
        {goal && <button type="button" className="danger" onClick={() => void remove()}>Удалить цель</button>}
      </div>
      <footer>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary save">Сохранить</button>
      </footer>
    </form>
  )
}

/** Цели на вкладке «Счета»: это отложенные деньги, а не отчёт. */
export function GoalsSection({ accounts, operations, base, rates }: Data) {
  const goals = useLiveQuery(() => db.goals.orderBy('order').toArray())
  const [editing, setEditing] = useState<Goal | 'new' | null>(null)
  if (!goals) return null
  const potential = potentialBalances(accounts, operations, base, rates)

  return (
    <>
      <section className="goals-section">
        <div className="head section-head">
          <h2>Цели</h2>
          <PlusButton label="Добавить цель" onClick={() => setEditing('new')} />
        </div>
        {goals.length > 0
            ? <GoalList goals={goals} accounts={accounts} operations={operations} base={base} rates={rates}
                potential={potential} onOpen={setEditing} />
            : <p className="card muted">Укажите сумму и срок — приложение подскажет, сколько откладывать в месяц.</p>}
      </section>
      {editing && (
        <GoalForm goal={editing === 'new' ? undefined : editing} goals={goals} accounts={accounts}
          operations={operations} base={base} rates={rates}
          onDone={() => setEditing(null)} />
      )}
    </>
  )
}
