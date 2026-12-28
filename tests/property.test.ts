import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { deleteAccount, feeId } from '../src/db/actions'
import { exportBackup, importBackup } from '../src/db/backup'
import { FinanceDb } from '../src/db/db'
import { parseBackup } from '../src/domain/backup'
import { accountBalances, propertyOperations, propertyTotals, propertyYears } from '../src/domain/ledger'
import type { Account, Operation } from '../src/domain/types'

const flat: Account = { id: 'flat', name: 'Квартира', currencies: ['USD'], opening: { USD: 40_000 }, order: 0, archived: false, group: 'property' }
const bank: Account = { ...flat, id: 'bank', name: 'Банк', opening: { USD: 500_000 }, group: 'bank' }
const common = { date: '2026-12-01', note: '', createdAt: 0, rateApprox: false }
const move = (id: string, from: string, to: string, amount: number): Operation => ({
  ...common, id, kind: 'transfer', parts: [],
  legs: [{ accountId: from, currency: 'USD', amount: -amount }, { accountId: to, currency: 'USD', amount }],
})
const flow = (id: string, kind: 'expense' | 'income', amount: number, more: Partial<Operation> = {}, accountId = 'bank'): Operation => ({
  ...common, id, kind, legs: [{ accountId, currency: 'USD', amount: kind === 'expense' ? -amount : amount }],
  parts: [{ categoryId: '', amount, baseAmount: amount }], ...more,
})
const totals = (operations: Operation[], account = flat) => propertyTotals(account, operations, 'USD')
const held = [
  move('pay', 'bank', 'flat', 60_000), flow(feeId('pay'), 'expense', 100, { feeOf: 'pay' }), move('repair', 'bank', 'flat', 10_000),
  flow('notary', 'expense', 4_900, { property: 'flat' }), flow('other', 'expense', 777, { property: 'flat-2' }), flow('food', 'expense', 50),
]

it('уплаченное и связанные расходы, у каждой квартиры свои', () => {
  expect(totals(held)).toMatchObject({ put: 110_000, expenses: 5_000, spent: 115_000, received: 0, sold: false })
  expect(propertyOperations('flat', held).map((o) => o.id)).toEqual(['pay', 'pay-fee', 'repair', 'notary'])
  expect(totals(held, { ...flat, id: 'flat-2', opening: {} })).toMatchObject({ put: 0, expenses: 777 })
  // Новая оценка — не трата, возврат расхода его уменьшает.
  const more: Operation[] = [{ ...common, id: 'fix', kind: 'fix', parts: [], legs: [{ accountId: 'flat', currency: 'USD', amount: 9_000 }] },
    { ...flow('back', 'expense', -900, { property: 'flat' }) }]
  expect(totals([...held, ...more])).toMatchObject({ put: 110_000, expenses: 4_100 })
  expect(propertyTotals({ ...flat, currencies: ['PLN'], opening: { PLN: 5 } }, held, 'USD')).toBeNull()
})

it('после продажи — прибыль за вычетом расходов, вместе с арендой', () => {
  const sale = [move('sale', 'flat', 'bank', 110_000), flow('profit', 'income', 20_000, { property: 'flat' })]
  expect(totals([...held, ...sale])).toMatchObject({ received: 130_000, sold: true, result: 15_000 })
  expect(totals([...held, flow('rent', 'income', 3_000, { property: 'flat' })])).toMatchObject({ received: 3_000, sold: false })
  // Продали дешевле: разница — расход с самого счёта, второй раз не вычитается.
  const loss = [move('sale', 'flat', 'bank', 90_000), flow('loss', 'expense', 20_000, {}, 'flat')]
  expect(totals([...held, ...loss])).toMatchObject({ expenses: 5_000, received: 90_000, sold: true, result: -25_000 })
})

it('по годам: чистый доход аренды, а сумма лет после продажи равна прибыли', () => {
  const rent = [flow('rent', 'income', 12_000, { property: 'flat', date: '2028-03-01' }), flow('tax', 'expense', 2_500, { property: 'flat', date: '2028-04-01' }),
    flow('alien', 'income', 999, { property: 'flat-2', date: '2028-04-01' })]
  expect(propertyYears('flat', [...held, ...rent])).toEqual([
    { year: '2028', income: 12_000, expense: 2_500 }, { year: '2026', income: 0, expense: 5_000 }])
  const net = (list: Operation[]) => propertyYears('flat', list).reduce((sum, y) => sum + y.income - y.expense, 0)
  const gain = [...held, ...rent, move('sale', 'flat', 'bank', 110_000), flow('profit', 'income', 20_000, { property: 'flat' })]
  const loss = [...held, ...rent, move('sale', 'flat', 'bank', 90_000), flow('loss', 'expense', 20_000, {}, 'flat')]
  expect([net(gain), net(loss)]).toEqual([totals(gain)!.result, totals(loss)!.result])
})

it('пометка не меняет остаток, уходит в копию и снимается при удалении счёта', async () => {
  const db = new FinanceDb('property')
  await db.accounts.bulkAdd([flat, bank])
  await db.saveOperation(flow('notary', 'expense', 4_900, { property: 'flat' }))
  expect(accountBalances([flat], await db.operations.toArray()).get('flat')!.get('USD')).toBe(40_000)
  const copy = new FinanceDb('property-copy')
  await importBackup(copy, parseBackup(await exportBackup(db)))
  expect((await copy.operations.get('notary'))!.property).toBe('flat')
  await deleteAccount(copy, 'flat')
  expect((await copy.operations.get('notary'))!.property).toBeUndefined()
  await db.delete()
  await copy.delete()
})
