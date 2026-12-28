import { expect, it } from 'vitest'
import { categoryOperations, lastUsedAccount } from '../src/domain/history'
import type { Account, Operation } from '../src/domain/types'

const op = (id: string, date: string, accountId: string, parts: [string, number][], kind: 'expense' | 'income' = 'expense') => ({
  id, date, kind, note: '', createdAt: Number(id), rateApprox: false,
  legs: [{ accountId, currency: 'USD', amount: kind === 'expense' ? -1 : 1 }],
  parts: parts.map(([categoryId, amount]) => ({ categoryId, amount, baseAmount: amount })),
}) as Operation
const operations = [
  op('1', '2026-12-01', 'a', [['food', 100], ['home', 50]]),
  op('2', '2026-11-01', 'b', [['food', 30]]),
  op('3', '2026-10-01', 'c', [['', 5]]),
  op('4', '2026-12-05', 'a', [['', 7]], 'income'),
]

it('у разбитой операции считается только часть своей категории', () => {
  expect(categoryOperations(operations, { kind: 'expense', period: '2026-12', categoryId: 'food' }))
    .toEqual({ operations: [operations[0]], total: 100 })
  expect(categoryOperations(operations, { kind: 'expense', period: '2026', categoryId: 'food' }).total).toBe(130)
})

it('без категории — только операции своего вида', () => {
  expect(categoryOperations(operations, { kind: 'expense', period: '', categoryId: '' }).operations.map((o) => o.id)).toEqual(['3'])
})

it('подставляет счёт последней траты, но не архивный', () => {
  const accounts = [{ id: 'a' }, { id: 'b' }, { id: 'c', archived: true }] as Account[]
  expect(lastUsedAccount(operations, accounts)).toBe('b')
  expect(lastUsedAccount([], accounts)).toBeUndefined()
})

it('«Прочее» бюджета считает вместе и категории без плана', () => {
  const both = categoryOperations(operations, { kind: 'expense', period: '', categoryId: '', also: ['food'] })
  const one = (categoryId: string) => categoryOperations(operations, { kind: 'expense', period: '', categoryId })
  expect(both.total).toBe(one('').total + one('food').total)
  expect(new Set(both.operations.map((o) => o.id))).toEqual(new Set([...one('').operations, ...one('food').operations].map((o) => o.id)))
})
