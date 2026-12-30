import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { copyPlan, previousPlanMonth, saveMonthBudget, setCategoryPlan, setMonthAmount } from '../src/db/actions'
import { FinanceDb } from '../src/db/db'
import { activeRows, categoryRows, monthForecast, planState } from '../src/domain/budget'
import type { Category, Operation } from '../src/domain/types'

const categories: Category[] = [
  { id: 'food', name: 'Продукты', kind: 'expense', order: 0 },
  { id: 'kids', name: 'Дети', kind: 'expense', order: 1 },
  { id: 'pay', name: 'Зарплата', kind: 'income', order: 2 },
]
const operation = (kind: 'expense' | 'income', categoryId: string, amount: number): Operation => ({
  id: categoryId + amount, kind, date: '2026-12-10', note: '', rateApprox: false, createdAt: 0, legs: [],
  parts: [{ categoryId, amount, baseAmount: amount }],
})
const operations = [operation('expense', 'food', 400), operation('expense', '', 50), operation('income', 'pay', 700)]
const plans = [
  { categoryId: 'food', month: '2026-12', amount: 300 },
  { categoryId: 'kids', month: '2026-12', amount: 200 },
  { categoryId: 'kids', month: '2026-11', amount: 999 },
]
const rows = categoryRows('2026-12', operations, categories, plans)
const plan = { month: '2026-12', expectedIncome: 1000, expenseLimit: 800 }
const base = { month: '2026-12', currentMonth: '2026-12', plan, incomePlanned: 0, rows, operations }

describe('бюджет месяца', () => {
  it('категории расходов и «без категории», без переноса из прошлого месяца', () => {
    expect(rows).toEqual([
      { categoryId: 'food', spent: 400, planned: 300 },
      { categoryId: 'kids', spent: 0, planned: 200 },
      { categoryId: '', spent: 50, planned: 0 },
    ])
  })
  it('на главной сначала перерасход', () => {
    expect(activeRows(rows).map((r) => r.categoryId)).toEqual(['food', '', 'kids'])
  })
  it('нераспределённое — это план для трат вне бюджета', () => {
    expect(monthForecast(base))
      .toMatchObject({ totalIncome: 1000, limit: 800, planned: 500, unallocated: 300, rest: { planned: 300, spent: 50 } })
  })
  it('без общих сумм берутся суммы по категориям', () => {
    expect(monthForecast({ ...base, plan: undefined, incomePlanned: 600 }))
      .toMatchObject({ totalIncome: 600, limit: 500, unallocated: 0, rest: { planned: 0, spent: 50 } })
  })
})

describe('состояние категории на главной', () => {
  it('различает сверх плана, почти всё, ровно по плану и спокойный ход', () => {
    const state = (spent: number, planned: number) => planState({ spent, planned }, 100)
    expect(state(500, 0)).toBe('none')
    expect(state(79_00, 100_00)).toBe('calm')
    expect(state(80_00, 100_00)).toBe('close')
    expect(state(100_00, 100_00)).toBe('done')
    expect(state(100_30, 100_00)).toBe('done')
    expect(state(101_00, 100_00)).toBe('over')
    expect(state(-20_00, 100_00)).toBe('calm')
  })
})

describe('план месяца', () => {
  it('форма сохраняет всё разом, а при ошибке — ничего', async () => {
    const db = new FinanceDb('budget-form')
    await saveMonthBudget(db, '2026-12', { income: 1000, categories: { 'category-0': 300 } })
    await expect(saveMonthBudget(db, '2026-12', { income: 2000, categories: { 'category-0': -1 } })).rejects.toThrow()
    expect(await db.months.get('2026-12')).toMatchObject({ expectedIncome: 1000 })
    expect((await db.categoryPlans.get(['category-0', '2026-12']))?.amount).toBe(300)
    await db.delete()
  })
  it('копирует в пустой месяц и не затирает заполненный', async () => {
    const db = new FinanceDb('plans')
    await setMonthAmount(db, '2026-12', 'expectedIncome', 1000)
    await setMonthAmount(db, '2026-12', 'expenseLimit', 800)
    await setCategoryPlan(db, 'category-0', '2026-12', 300)
    expect(await previousPlanMonth(db, '2027-02')).toBe('2026-12')
    await copyPlan(db, '2026-12', '2027-02')
    expect(await db.months.get('2027-02')).toMatchObject({ expectedIncome: 1000, expenseLimit: 800 })
    expect((await db.categoryPlans.get(['category-0', '2027-02']))?.amount).toBe(300)
    await expect(copyPlan(db, '2026-12', '2027-02')).rejects.toThrow('уже есть')
    await db.delete()
  })
})
