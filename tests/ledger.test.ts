import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { FinanceDb } from '../src/db/db'
import { accountBalances, monthTotals, topCategories, totalBalance, validateOperation } from '../src/domain/ledger'
import type { Account, Operation } from '../src/domain/types'

const card: Account = {
  id: 'card', name: 'Карта', currencies: ['UAH', 'USD'],
  opening: { UAH: 100000 }, order: 0, archived: false,
}

const op = (patch: Partial<Operation>): Operation => ({
  id: 'o1', kind: 'expense', date: '2026-12-10', note: '',
  legs: [{ accountId: 'card', currency: 'UAH', amount: -3000 }],
  parts: [
    { categoryId: 'c', budgetId: 'family', amount: 2000, baseAmount: 2000 },
    { categoryId: 'c', amount: 1000, baseAmount: 1000 },
  ],
  rateApprox: false, createdAt: 0, ...patch,
})

const exchange = op({
  id: 'o2', kind: 'transfer', parts: [],
  legs: [
    { accountId: 'card', currency: 'UAH', amount: -45342 },
    { accountId: 'card', currency: 'USD', amount: 1000 },
  ],
})

describe('операции и остатки', () => {
  it('принимает разделённый расход и обмен внутри счёта', () => {
    expect(validateOperation(op({}), [card])).toEqual([])
    expect(validateOperation(exchange, [card])).toEqual([])
  })
  it('отклоняет несходящуюся разбивку и чужую валюту', () => {
    const bad = op({ legs: [{ accountId: 'card', currency: 'EUR', amount: -5000 }] })
    expect(validateOperation(bad, [card])).toHaveLength(2)
  })
  it('считает доходы и расходы месяца без переводов', () => {
    const operations = [op({}), exchange, op({ id: 'i', kind: 'income' }), op({ id: 'old', date: '2026-11-01' })]
    expect(monthTotals('2026-12', operations)).toEqual({ income: 3000, expense: 3000 })
  })
  it('выбирает крупнейшие категории и складывает остальные', () => {
    const part = (categoryId: string, amount: number) => ({ categoryId, amount, baseAmount: amount })
    const spent = op({ parts: [part('a', 10), part('b', 50), part('c', 30), part('a', 5)] })
    expect(topCategories('2026-12', [spent, exchange], 2))
      .toEqual({ top: [{ categoryId: 'b', amount: 50 }, { categoryId: 'c', amount: 30 }], rest: 15 })
  })
  it('считает остатки по валютам и общий баланс', () => {
    const balances = accountBalances([card], [op({}), exchange])
    expect(Object.fromEntries(balances.get('card')!)).toEqual({ UAH: 51658, USD: 1000 })
    const table = { date: '2026-12-15', base: 'USD', rates: { UAH: 45.342 }, source: 'frankfurter' as const }
    expect(totalBalance(balances, 'UAH', table)).toEqual({ total: 97000, missing: [] })
    expect(totalBalance(balances, 'UAH')).toEqual({ total: 51658, missing: ['USD'] })
  })
})

describe('база', () => {
  it('начинает с USD и переводит пустую базу v1 на USD', async () => {
    const old = new Dexie('old')
    old.version(1).stores({ operations: 'id, date', settings: 'key' })
    await old.table('settings').add({ key: 'baseCurrency', value: 'UAH' })
    old.close()
    for (const name of ['old', 'fresh']) {
      const db = new FinanceDb(name)
      expect((await db.settings.get('baseCurrency'))?.value).toBe('USD')
      await db.delete()
    }
  })

  it('создаёт три бюджета и не сохраняет неверную операцию', async () => {
    const db = new FinanceDb('test')
    expect((await db.budgets.orderBy('order').toArray()).map((b) => b.name))
      .toEqual(['Налоги', 'Аренда', 'Семья', 'Остальное'])
    expect((await db.categories.get('category-1'))?.budgetId).toBe('budget-1')
    await expect(db.saveOperation(op({}))).rejects.toThrow('Счёт не найден')
    await db.accounts.add(card)
    await db.saveOperation(op({}))
    expect(await db.operations.count()).toBe(1)
    await db.delete()
  })
})
