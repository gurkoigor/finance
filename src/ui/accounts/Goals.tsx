import { CheckCircleIcon, FlagIcon, XIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { deleteGoal, newId, saveGoal } from '../../db/actions'
import { db } from '../../db/db'
import { groupOf } from '../../domain/accountGroups'
import { byDeadline, goalProgress, markedFor, partSaved, queueOf, sourcesOf, withSources } from '../../domain/goals'
import { paidBalances, potentialBalances } from '../../domain/ledger'
import { amountToInput, parseAmount } from '../../domain/money'
import type { Account, Goal, GoalSource, Operation, RateTable } from '../../domain/types'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { formatMonth, thisMonth } from '../shared/dates'
import { aboutMoney, shortMoney } from '../shared/shortMoney'
import { useBackClose } from '../shared/useBackClose'

interface Data {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
}

/** Карточки целей: сколько накоплено из скольки и сколько откладывать в месяц. */
function GoalList({ goals, accounts, operations, base, rates, potential, onOpen }: Data & {
  goals: Goal[]
  /** Считать инвестиции по текущей стоимости; без него — сколько вложено. */
  potential?: ReturnType<typeof potentialBalances>
  onOpen: (goal: Goal) => void
}) {
  const balances = potential?.balances ?? paidBalances(accounts, operations)
  const month = thisMonth()

  return (
    <ul className="goals">
      {[...goals].sort(byDeadline).map((goal) => {
        const p = goalProgress(goal, balances, rates, month, goals, operations, potential?.growth)
        const money = (amount: number) => shortMoney(amount, goal.currency)
        // Цель в другой валюте: рядом — примерно в основной.
        const about = (amount: number | null) => aboutMoney(amount, goal.currency, base, rates)
        const nameOf = (id: string) => `«${accounts.find((a) => a.id === id)?.name ?? '—'}»`
        const queues = p.shares.filter((s) => !s.part).map((s) => queueOf(goal, goals, s.accountId)).filter((q) => q.length > 1)
        const before = queues.map((q) => q[q.indexOf(goal) - 1]).find(Boolean)
        const several = p.shares.length > 1
        const note = [
          p.overdue && 'срок прошёл',
          p.perMonth !== null && `по ${money(p.perMonth)}${about(p.perMonth) && ` (${about(p.perMonth)})`} в месяц`,
          goal.deadline && `к сроку: ${formatMonth(goal.deadline).toLowerCase()}`,
          p.shares.length === 1 && `${p.shares[0].part ? 'часть счёта' : 'счёт'} ${nameOf(p.shares[0].accountId)}`,
          queues.length > 0 && (before ? `после цели «${before.name}»` : 'первая в очереди'),
        ].filter(Boolean).join(' · ')
        return (
          <li key={goal.id}>
            <button type="button" className="budget-row good" onClick={() => onOpen(goal)}>
              <span className="tile" aria-hidden="true">
                {p.done ? <CheckCircleIcon className="glyph plus" weight="fill" /> : <FlagIcon className="glyph" weight="fill" />}
              </span>
              <span className="what">
                {goal.name}
                <small className="muted">{p.saved === null ? 'нет курса' : money(p.saved)} из {money(goal.target)}</small>
                {about(p.saved) && <small className="muted">{about(p.saved)} из {about(goal.target).slice(2)}</small>}
              </span>
              <span className="left">
                <strong>{p.done ? '100%' : money(p.left)}</strong>
                <small className="muted">{p.done ? 'достигнута' : 'осталось'}</small>
                {!p.done && about(p.saved) && <small className="muted">{about(p.left)}</small>}
              </span>
              <span className="track" aria-hidden="true"><i style={{ width: `${p.share * 100}%` }} /></span>
              {several && (
                <small className="note shares">
                  {p.shares.map((s) => (
                    <span key={s.accountId}>{nameOf(s.accountId)} {s.amount === null ? 'нет курса' : money(s.amount)} {about(s.amount) && <span className="muted">{about(s.amount)}</span>}</span>
                  ))}
                </small>
              )}
              {p.shares.filter((s) => s.short).map((s) => (
                <small className="note error" key={s.accountId}>На счёте {nameOf(s.accountId)} меньше, чем отложено на цели</small>
              ))}
              {note && <small className={`note ${p.overdue ? 'error' : 'muted'}`}>{note}</small>}
            </button>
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
  useBackClose(onDone)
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
    // На инвестиционном счёте обычно лежит не только на цель.
    const row = { accountId: id, part: groupOf(accounts.find((a) => a.id === id)!) === 'invest', text: '' }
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
    <form className="entry" onSubmit={(e) => void submit(e)}>
      <header>
        <button type="button" className="close" aria-label="Закрыть" onClick={onDone}><XIcon className="glyph" /></button>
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
            {wholes.size > 1 ? 'На эти счета' : 'На этот счёт'} копится и {neighbours.map((g) => `«${g.name}»`).join(', ')}. Деньги сначала идут в цель с более ранним
            сроком, остальное — в следующую. Цель без срока — последняя.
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
  const [ahead, setAhead] = useState(false)
  if (!goals) return null
  const potential = potentialBalances(accounts, operations, base, rates)
  // Пока стоимость инвестиций в целях не отличается от вложенного, переключать нечего.
  const differs = goals.some((g) => sourcesOf(g).some((s) => potential.growth.has(s.accountId)))

  return (
    <>
      <section className="goals-section">
        <div className="head section-head">
          <h2>Цели</h2>
          {differs && (
            <div className="segmented two" role="group" aria-label="Как считать инвестиции">
              <button type="button" aria-pressed={!ahead} onClick={() => setAhead(false)}>Факт</button>
              <button type="button" aria-pressed={ahead} onClick={() => setAhead(true)}>Потенциал</button>
            </div>
          )}
          <button type="button" className="quiet" onClick={() => setEditing('new')}>Добавить</button>
        </div>
        <div className="card">
          {goals.length > 0
            ? <GoalList goals={goals} accounts={accounts} operations={operations} base={base} rates={rates}
                potential={differs && ahead ? potential : undefined} onOpen={setEditing} />
            : <p className="muted">Укажите сумму и срок — приложение подскажет, сколько откладывать в месяц.</p>}
        </div>
      </section>
      {editing && (
        <GoalForm goal={editing === 'new' ? undefined : editing} goals={goals} accounts={accounts}
          operations={operations} base={base} rates={rates}
          onDone={() => setEditing(null)} />
      )}
    </>
  )
}
