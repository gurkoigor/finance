import { expect, it } from 'vitest'
import { categoryOperations, scaleMarks } from '../src/domain/history'
import { monthTotals, topCategories } from '../src/domain/ledger'
import { inPeriod, periodOf, selectOperations } from '../src/domain/period'
import type { Operation } from '../src/domain/types'

const op = (id: string, date: string, accountId: string, parts: [string, number][]) => ({
  id, date, kind: 'expense', note: '', createdAt: Number(id), rateApprox: false,
  legs: [{ accountId, currency: 'USD', amount: -parts.reduce((sum, [, amount]) => sum + amount, 0) }],
  parts: parts.map(([categoryId, amount]) => ({ categoryId, amount, baseAmount: amount })),
}) as Operation
const operations = [
  op('1', '2026-12-01', 'a', [['food', 100], ['home', 50]]),
  op('2', '2026-10-31', 'b', [['food', 30]]),
  op('3', '2026-09-30', 'a', [['', 5]]),
]

it('месяц, квартал, год, всё время и свои даты', () => {
  expect(['2026-01', '2026-03', '2026-04', '2026-12'].map((m) => periodOf(m, 'quarter')))
    .toEqual(['2026-Q1', '2026-Q1', '2026-Q2', '2026-Q4'])
  const found = (period: string) => operations.filter((o) => inPeriod(o.date, period)).map((o) => o.id)
  expect(found('2026-12')).toEqual(['1'])
  expect(found('2026-Q4')).toEqual(['1', '2'])
  expect(found('2025-Q4')).toEqual([])
  expect(found('2026')).toEqual(['1', '2', '3'])
  expect(found('')).toEqual(['1', '2', '3'])
  expect(found('2026-09-30..2026-10-31')).toEqual(['2', '3'])
})

it('отчёт по выбранным счетам и категориям считает только их части', () => {
  expect(selectOperations(operations, { accounts: null, categories: null })).toBe(operations)
  const food = selectOperations(operations, { accounts: ['a'], categories: ['food'] })
  expect(monthTotals('2026-12', food).expense).toBe(100)
  expect(topCategories('2026', food).top).toEqual([{ categoryId: 'food', amount: 100 }])
  expect(selectOperations(operations, { accounts: null, categories: [''] }).map((o) => o.id)).toEqual(['3'])
  expect(operations[0].parts).toHaveLength(2)
})

it('список категории учитывает квартал и счета', () => {
  const slice = { kind: 'expense', period: '2026-Q4', categoryId: 'food' } as const
  expect(categoryOperations(operations, slice).total).toBe(130)
  expect(categoryOperations(operations, { ...slice, accounts: ['b'] }).total).toBe(30)
})

it('шкала графика — круглые числа, при долгах есть и отметки ниже нуля', () => {
  expect(scaleMarks(0, 104_000)).toEqual([0, 50_000, 100_000])
  expect(scaleMarks(0, 90_000)).toEqual([0, 30_000, 60_000, 90_000])
  expect(scaleMarks(-40, 50)).toEqual([-30, 0, 30])
  expect(scaleMarks(0, 0)).toEqual([0])
})
