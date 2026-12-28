import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { saveMonthBudget } from '../../db/actions'
import { db } from '../../db/db'
import { categoryRows, monthForecast, plannedSum } from '../../domain/budget'
import { amountToInput, formatAmount, parseAmount } from '../../domain/money'
import type { Category, CategoryPlan, Month, MonthPlan, Operation } from '../../domain/types'
import { CategoryIcon, iconOf } from '../shared/CategoryIcon'
import { CategoryPicker } from '../shared/CategoryPicker'
import { InfoButton } from '../shared/InfoButton'
import { formatMonth, thisMonth } from '../shared/dates'
import { useBackClose } from '../shared/useBackClose'

interface Props {
  month: Month
  plans: CategoryPlan[]
  months: MonthPlan[]
  operations: Operation[]
  categories: Category[]
  base: string
  onDone: () => void
}

/** Отдельная форма плана месяца: пока не нажато «Сохранить», в базе ничего не меняется. */
export function BudgetForm({ month, plans, months, operations, categories, base, onDone }: Props) {
  const plan = months.find((m) => m.month === month)
  const saved = (id: string) => plans.find((p) => p.categoryId === id && p.month === month)?.amount ?? 0
  const text = (amount: number) => (amount ? amountToInput(amount, base) : '')

  // Только изменённые поля: пустой ключ словаря — нетронутое значение из базы.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [added, setAdded] = useState<string[]>([])
  const [picking, setPicking] = useState<Category['kind'] | null>(null)
  const [error, setError] = useState('')

  const value = (key: string, stored: number) => drafts[key] ?? text(stored)
  const parsed = (key: string, stored: number) => {
    const draft = drafts[key]
    if (draft === undefined) return stored
    const amount = draft.trim() ? parseAmount(draft, base) : 0
    return amount !== null && amount >= 0 ? amount : null
  }

  const draftPlans = categories.map((c) => ({ categoryId: c.id, month, amount: parsed(c.id, saved(c.id)) ?? 0 }))
  const income = parsed('income', plan?.expectedIncome ?? 0)
  const limit = parsed('limit', plan?.expenseLimit ?? 0)
  const rows = categoryRows(month, operations, categories, draftPlans)
  const incomePlanned = plannedSum(month, categories, draftPlans, 'income')
  const forecast = monthForecast({
    month, currentMonth: thisMonth(), rows, operations, incomePlanned,
    plan: { month, expectedIncome: income ?? 0, expenseLimit: limit ?? 0 },
  })

  const shown = (kind: Category['kind']) => categories.filter((c) => c.kind === kind && (
    saved(c.id) || added.includes(c.id) || rows.some((r) => r.categoryId === c.id && r.spent)
  ))
  const money = (amount: number) => formatAmount(amount, base)
  const profit = forecast.totalIncome - forecast.limit
  const changed = Object.keys(drafts).length > 0

  const input = (key: string, label: string, stored: number, placeholder = '0') => (
    <input aria-label={`${label}, ${base}`} inputMode="decimal" placeholder={placeholder}
      value={value(key, stored)} aria-invalid={parsed(key, stored) === null}
      onChange={(e) => setDrafts({ ...drafts, [key]: e.target.value })} />
  )

  const close = () => {
    if (!changed || confirm('Выйти без сохранения? Изменения пропадут.')) onDone()
  }
  useBackClose(close)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const categoryAmounts: Record<string, number> = {}
    for (const key of Object.keys(drafts)) {
      const amount = parsed(key, 0)
      if (amount === null) return setError('Проверьте суммы: есть поле с ошибкой.')
      if (key !== 'income' && key !== 'limit') categoryAmounts[key] = amount
    }
    try {
      await saveMonthBudget(db, month, {
        income: drafts.income === undefined ? undefined : income!,
        limit: drafts.limit === undefined ? undefined : limit!,
        categories: categoryAmounts,
      })
      onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const section = (kind: Category['kind'], title: string, addLabel: string) => (
    <section className="card budget">
      <h2>{title}</h2>
      {shown(kind).map((c) => (
        <div className="line" key={c.id}>
          <span className="tile"><CategoryIcon name={iconOf(c)} /></span>
          <span>{c.name}</span>
          {input(c.id, `План на ${c.name}`, saved(c.id))}
        </div>
      ))}
      {kind === 'expense' && (
        <div className="line total-line">
          <span>{forecast.unallocated < 0 ? 'Распределено сверх расходов' : 'Осталось распределить'}</span>
          <InfoButton title="Осталось распределить">
            <p>Часть всех расходов, не разложенная по категориям. Это план на «Прочее»: из него идут траты без категории и по категориям без плана.</p>
          </InfoButton>
          <strong className={forecast.unallocated < 0 ? 'error' : undefined}>{money(Math.abs(forecast.unallocated))}</strong>
        </div>
      )}
      <button type="button" className="add-row" onClick={() => setPicking(kind)}>
        <PlusIcon className="glyph" weight="bold" />{addLabel}
      </button>
    </section>
  )

  return (
    <>
      <form className="entry" onSubmit={(e) => void submit(e)}>
        <header>
          <button type="button" className="close" aria-label="Закрыть" onClick={close}><XIcon className="glyph" /></button>
          <strong>Бюджет: {formatMonth(month)}</strong>
        </header>
        <div className="entry-body budget-fields">
          <section className="card budget">
            <h2>Общий бюджет</h2>
            <div className="line">
              <span>Все доходы</span>
              {input('income', 'Все доходы', plan?.expectedIncome ?? 0, text(incomePlanned) || '0')}
            </div>
            <div className="line">
              <span>Все расходы</span>
              {input('limit', 'Все расходы', plan?.expenseLimit ?? 0, text(forecast.planned) || '0')}
            </div>
            <div className="line total-line">
              <span>Прогнозируемая прибыль</span>
              <InfoButton title="Прогнозируемая прибыль">
                <p>Все доходы минус все расходы по плану.</p>
              </InfoButton>
              <strong className={profit < 0 ? 'error' : 'plus'}>{money(profit)}</strong>
            </div>
          </section>
          {section('expense', 'Расходы', 'Добавить категорию расходов')}
          {section('income', 'Доходы', 'Добавить категорию доходов')}
        </div>
        <footer>
          {error && <p className="error">{error}</p>}
          <button className="primary save">Сохранить</button>
        </footer>
      </form>
      {picking && (
        <CategoryPicker categories={categories} kind={picking} value="" withNone={false}
          onPick={(id) => { setAdded((ids) => [...ids, id]); setPicking(null) }} onClose={() => setPicking(null)} />
      )}
    </>
  )
}
