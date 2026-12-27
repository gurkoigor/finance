import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { deleteCategory, setCategoryPlan } from '../src/db/actions'
import { FinanceDb } from '../src/db/db'

describe('удаление категории', () => {
  it('оставляет операции без категории и убирает её план', async () => {
    const db = new FinanceDb('categories')
    await db.categories.put({ id: 'c', name: 'Кафе', kind: 'expense', order: 9 })
    await db.operations.put({
      id: 'o', kind: 'expense', date: '2026-12-05', note: '', createdAt: 1, rateApprox: false,
      legs: [{ accountId: 'a', currency: 'USD', amount: -300 }],
      parts: [{ categoryId: 'c', amount: 300, baseAmount: 300 }],
    })
    await setCategoryPlan(db, 'c', '2026-12', 1000)

    await deleteCategory(db, 'c')

    expect(await db.categories.get('c')).toBeUndefined()
    expect((await db.operations.get('o'))!.parts[0]).toMatchObject({ categoryId: '', baseAmount: 300 })
    expect(await db.categoryPlans.count()).toBe(0)
    await db.delete()
  })

  it('обновление базы убирает «Прочее», переименованное оставляет', async () => {
    for (const name of ['Прочее', 'Мелочи']) {
      const old = new Dexie(`upgrade-${name}`)
      old.version(4).stores({
        accounts: 'id, order', operations: 'id, date', categories: 'id, order', budgets: 'id, order',
        allocations: '[budgetId+month], month', rates: '[date+base]', settings: 'key',
        categoryPlans: '[categoryId+month], month', months: 'month',
      })
      await old.table('categories').add({ id: 'category-5', name, kind: 'expense', order: 5 })
      old.close()
      const db = new FinanceDb(`upgrade-${name}`)
      expect(await db.categories.count()).toBe(name === 'Прочее' ? 0 : 1)
      await db.delete()
    }
  })

  it('в новой базе «Прочего» нет, остальные id прежние', async () => {
    const db = new FinanceDb('fresh-categories')
    const categories = await db.categories.orderBy('order').toArray()
    expect(categories.map((c) => c.id)).toEqual(
      ['category-0', 'category-1', 'category-2', 'category-3', 'category-4', 'category-6', 'category-7'])
    await db.delete()
  })
})
