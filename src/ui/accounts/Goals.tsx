import { CheckCircleIcon, FlagIcon, XIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { deleteGoal, newId, saveGoal } from '../../db/actions'
import { db } from '../../db/db'
import { goalProgress } from '../../domain/goals'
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
      {goals.map((goal) => {
        const p = goalProgress(goal, balances, rates, month)
        const money = (amount: number) => shortMoney(amount, goal.currency)
        const account = accounts.find((a) => a.id === goal.accountId)
        const note = [
          p.overdue && 'срок прошёл',
          p.perMonth !== null && `по ${money(p.perMonth)} в месяц`,
          goal.deadline && `к сроку: ${formatMonth(goal.deadline).toLowerCase()}`,
          account && `счёт «${account.name}»`,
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
              {note && <small className={`note ${p.overdue ? 'error' : 'muted'}`}>{note}</small>}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function GoalForm({ goal, goals, accounts, base, onDone }: {
  goal?: Goal
  goals: Goal[]
  accounts: Account[]
  base: string
  onDone: () => void
}) {
  useBackClose(onDone)
  const [name, setName] = useState(goal?.name ?? '')
  const [currency, setCurrency] = useState(goal?.currency ?? base)
  const [target, setTarget] = useState(goal ? amountToInput(goal.target, goal.currency) : '')
  const [saved, setSaved] = useState(goal?.saved ? amountToInput(goal.saved, goal.currency) : '')
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const [accountId, setAccountId] = useState(goal?.accountId ?? '')
  const [error, setError] = useState('')
  const taken = new Set(goals.filter((g) => g.id !== goal?.id).map((g) => g.accountId))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const amount = parseAmount(target, currency)
    const have = saved.trim() ? parseAmount(saved, currency) : 0
    if (!amount) return setError('Введите сумму цели')
    if (have === null) return setError('Неверная сумма «Уже отложено»')
    try {
      await saveGoal(db, {
        id: goal?.id ?? newId(), name, currency, target: amount, saved: have,
        deadline: deadline || undefined, accountId: accountId || undefined,
        order: goal?.order ?? Date.now(),
      })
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
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Вношу сумму вручную</option>
            {accounts.filter((a) => a.id === accountId || (!a.archived && !taken.has(a.id)))
              .map((a) => <option key={a.id} value={a.id}>Остаток счёта «{a.name}»</option>)}
          </select>
        </label>
        {!accountId && (
          <label>Уже отложено<input inputMode="decimal" placeholder="0" value={saved} onChange={(e) => setSaved(e.target.value)} /></label>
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
        <GoalForm goal={editing === 'new' ? undefined : editing} goals={goals} accounts={accounts} base={base}
          onDone={() => setEditing(null)} />
      )}
    </>
  )
}
