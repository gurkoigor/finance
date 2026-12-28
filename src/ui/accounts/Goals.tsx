import { CheckCircleIcon, FlagIcon, XIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { deleteGoal, newId, saveGoal } from '../../db/actions'
import { db } from '../../db/db'
import { groupOf } from '../../domain/accountGroups'
import { byDeadline, goalProgress, markedFor, partSaved, queueOf } from '../../domain/goals'
import { accountBalances } from '../../domain/ledger'
import { amountToInput, parseAmount } from '../../domain/money'
import type { Account, Goal, Operation, RateTable } from '../../domain/types'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { formatMonth, thisMonth } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'
import { useBackClose } from '../shared/useBackClose'

interface Data {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
}

/** Карточки целей: сколько накоплено из скольки и сколько откладывать в месяц. */
function GoalList({ goals, accounts, operations, rates, onOpen }: Omit<Data, 'base'> & {
  goals: Goal[]
  onOpen: (goal: Goal) => void
}) {
  const balances = accountBalances(accounts, operations)
  const month = thisMonth()

  return (
    <ul className="goals">
      {[...goals].sort(byDeadline).map((goal) => {
        const p = goalProgress(goal, balances, rates, month, goals, operations)
        const queue = queueOf(goal, goals)
        const place = queue.indexOf(goal)
        const money = (amount: number) => shortMoney(amount, goal.currency)
        const account = accounts.find((a) => a.id === goal.accountId)
        const note = [
          p.overdue && 'срок прошёл',
          p.perMonth !== null && `по ${money(p.perMonth)} в месяц`,
          goal.deadline && `к сроку: ${formatMonth(goal.deadline).toLowerCase()}`,
          account && `${goal.part ? 'часть счёта' : 'счёт'} «${account.name}»`,
          queue.length > 1 && (place ? `после цели «${queue[place - 1].name}»` : 'первая в очереди'),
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
              </span>
              <span className="left">
                <strong>{p.done ? '100%' : money(p.left)}</strong>
                <small className="muted">{p.done ? 'достигнута' : 'осталось'}</small>
              </span>
              <span className="track" aria-hidden="true"><i style={{ width: `${p.share * 100}%` }} /></span>
              {p.short && <small className="note error">На счёте «{account?.name}» меньше, чем отложено на цели</small>}
              {note && <small className={`note ${p.overdue ? 'error' : 'muted'}`}>{note}</small>}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function GoalForm({ goal, goals, accounts, operations, base, rates, onDone }: Data & {
  goal?: Goal
  goals: Goal[]
  onDone: () => void
}) {
  useBackClose(onDone)
  const [name, setName] = useState(goal?.name ?? '')
  const [currency, setCurrency] = useState(goal?.currency ?? base)
  const [target, setTarget] = useState(goal ? amountToInput(goal.target, goal.currency) : '')
  // У части счёта человек видит всё отложенное вместе с пометками в операциях.
  const [initial] = useState(() => {
    const sum = goal && (goal.part ? partSaved(goal, operations, rates) ?? goal.saved : goal.saved)
    return sum ? amountToInput(sum, goal!.currency) : ''
  })
  const [saved, setSaved] = useState(initial)
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const [accountId, setAccountId] = useState(goal?.accountId ?? '')
  const [part, setPart] = useState(goal?.part ?? false)
  const [error, setError] = useState('')
  const neighbours = accountId && !part ? goals.filter((g) => g.id !== goal?.id && g.accountId === accountId && !g.part) : []

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const amount = parseAmount(target, currency)
    const have = saved.trim() ? parseAmount(saved, currency) : 0
    const isPart = !!accountId && part
    if (!amount) return setError('Введите сумму цели')
    if (have === null || (have < 0 && saved !== initial)) return setError('Неверная сумма «Уже отложено»')
    const next: Goal = {
      id: goal?.id ?? newId(), name, currency, target: amount, saved: have,
      deadline: deadline || undefined, accountId: accountId || undefined,
      ...(isPart ? { part: true } : {}),
      order: goal?.order ?? Date.now(),
    }
    // Помеченное в операциях уже посчитано, отдельно хранится только остальное.
    const same = goal?.part && saved === initial && goal.accountId === accountId && goal.currency === currency
    if (isPart) next.saved = same ? goal.saved : have - (markedFor(next, operations, rates) ?? 0)
    try {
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
        </label>
        <label>Срок (можно не указывать)
          <input type="month" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
        <label>Где копится
          <select value={accountId} onChange={(e) => {
            const chosen = accounts.find((a) => a.id === e.target.value)
            setAccountId(e.target.value)
            // На инвестиционном счёте обычно лежит не только на цель.
            setPart(!!chosen && groupOf(chosen) === 'invest')
          }}>
            <option value="">Вношу сумму вручную</option>
            {accounts.filter((a) => a.id === accountId || !a.archived)
              .map((a) => <option key={a.id} value={a.id}>Счёт «{a.name}»</option>)}
          </select>
        </label>
        {accountId && (
          <div className="segmented two" role="group" aria-label="Сколько со счёта идёт на цель">
            <button type="button" aria-pressed={!part} onClick={() => setPart(false)}>Весь счёт</button>
            <button type="button" aria-pressed={part} onClick={() => setPart(true)}>Часть счёта</button>
          </div>
        )}
        {neighbours.length > 0 && (
          <p className="muted">
            На этот счёт копится и {neighbours.map((g) => `«${g.name}»`).join(', ')}. Деньги сначала идут в цель с более ранним
            сроком, остальное — в следующую. Цель без срока — последняя.
          </p>
        )}
        {(!accountId || part) && (
          <label>Уже отложено<input inputMode="decimal" placeholder="0" value={saved} onChange={(e) => setSaved(e.target.value)} /></label>
        )}
        {accountId && part && (
          <p className="muted">Когда деньги приходят на этот счёт или уходят с него, в операции можно указать, сколько из них относится к цели.</p>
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

  return (
    <>
      <section className="goals-section">
        <div className="head section-head">
          <h2>Цели</h2>
          <button type="button" className="quiet" onClick={() => setEditing('new')}>Добавить</button>
        </div>
        <div className="card">
          {goals.length > 0
            ? <GoalList goals={goals} accounts={accounts} operations={operations} rates={rates} onOpen={setEditing} />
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
