import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { archiveAccount, fixBalance, saveAccount } from '../src/db/actions'
import { FinanceDb } from '../src/db/db'
import { splitPlanned } from '../src/domain/history'
import { accountBalances } from '../src/domain/ledger'
import type { Account, Operation } from '../src/domain/types'

const salary = (id: string, date: string, createdAt = 0): Operation => ({
  id, kind: 'income', date, note: '', createdAt, rateApprox: false,
  legs: [{ accountId: 'a', currency: 'USD', amount: 900 }], parts: [{ categoryId: '', amount: 900, baseAmount: 900 }],
})
const account: Account = { id: 'a', name: 'a', currencies: ['USD'], opening: { USD: 100 }, order: 0, archived: false }

it('операция ждёт своей даты и учитывается с самого этого дня', () => {
  const all = [salary('late', '2027-02-01'), salary('now', '2026-12-28'), salary('soon', '2027-01-01')]
  const ids = (day: string) => {
    const { operations, planned } = splitPlanned(all, day)
    return [operations.map((o) => o.id), planned.map((o) => o.id)]
  }
  expect(ids('2026-12-28')).toEqual([['now'], ['soon', 'late']])
  expect(ids('2027-01-01')).toEqual([['now', 'soon'], ['late']])
  expect(ids('2027-02-01')[1]).toEqual([])
})

it('исправление остатка не считает будущие деньги, а счёт с ними не закрыть', async () => {
  const db = new FinanceDb('planned')
  await saveAccount(db, account)
  await db.saveOperation(salary('soon', '2999-01-01'))
  await fixBalance(db, 'a', { USD: 80 }, { base: 'USD' })
  const { operations } = splitPlanned(await db.operations.toArray(), '2998-01-01')
  expect(accountBalances([account], operations).get('a')!.get('USD')).toBe(80)
  await expect(archiveAccount(db, account)).rejects.toThrow('будущей датой')
  expect((await db.accounts.get('a'))!.archived).toBe(false)
  await db.delete()
})
