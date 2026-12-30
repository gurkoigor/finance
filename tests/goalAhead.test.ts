import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { saveGoal, setGoalAhead } from '../src/db/actions'
import { FinanceDb } from '../src/db/db'
import { goalProgress, withAll } from '../src/domain/goals'
import type { Goal } from '../src/domain/types'

let db: FinanceDb
beforeEach(() => { db = new FinanceDb('goal-ahead') })
afterEach(() => db.delete())

it('запоминает выбор «Факт / Потенциал» только у своей цели', async () => {
  const goal = { name: 'Цель', target: 1000, currency: 'USD', saved: 0 }
  await saveGoal(db, { ...goal, id: 'a', order: 0 })
  await saveGoal(db, { ...goal, id: 'b', order: 1 })
  await setGoalAhead(db, 'a', true)
  expect((await db.goals.get('a'))!.ahead).toBe(true)
  expect((await db.goals.get('b'))!.ahead).toBeUndefined()
  await setGoalAhead(db, 'a', false)
  expect(await db.goals.get('a')).not.toHaveProperty('ahead')
})

it('«Засчитать весь счёт» берёт остаток вместо пустой части и не трогает другие счета', () => {
  const goal = { id: 'a', name: 'Цель', target: 100000, currency: 'USD', order: 0, saved: 0, accountId: 'cash',
    ahead: true, more: [{ accountId: 'broker', part: true, saved: 0 }] }
  const balances = new Map([['cash', new Map([['USD', 1000]])], ['broker', new Map([['USD', 11000]])]])
  expect(goalProgress(goal, balances, undefined, '2026-12').saved).toBe(1000)
  const all = withAll(goal, 'broker')
  expect(goalProgress(all, balances, undefined, '2026-12').saved).toBe(12000)
  expect(all.ahead).toBe(true)
})

it('общий счёт считается в целях один раз, а часть в другой валюте уменьшает первую цель', () => {
  const rates = { date: '2026-12-30', base: 'USD', source: 'frankfurter' as const, rates: { USD: 1, EUR: 0.5 } }
  const flat = { id: 'flat', name: 'Квартира', target: 20000000, currency: 'USD', order: 0, saved: 0, deadline: '2028-12',
    accountId: 'cash', more: [{ accountId: 'broker', saved: 0 }] }
  const car = { id: 'car', name: 'Машина', target: 3000000, currency: 'EUR', order: 1, saved: 0,
    accountId: 'broker', more: [{ accountId: 'cash', saved: 0 }] }
  const balances = new Map([['cash', new Map([['USD', 100000]])], ['broker', new Map([['USD', 1100000]])]])
  const saved = (goals: Goal[]) => goals.map((g) => goalProgress(g, balances, rates, '2026-12', goals).saved)
  expect(saved([flat, car])).toEqual([1200000, 0])
  // 300 € = 600 $: в квартире становится на 600 $ меньше, вместе по-прежнему 12 000 $.
  expect(saved([flat, { ...car, more: [{ accountId: 'cash', part: true, saved: 30000 }] }])).toEqual([1140000, 30000])
  // Срок машины раньше — деньги идут сначала в неё, в евро по курсу.
  expect(saved([flat, { ...car, deadline: '2027-06' }])).toEqual([0, 600000])
})
