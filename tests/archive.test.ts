import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { archiveAccount, saveAccount } from '../src/db/actions'
import { FinanceDb } from '../src/db/db'
import { balanceHistory } from '../src/domain/history'
import { accountBalances, monthTotals } from '../src/domain/ledger'
import type { Account, Operation } from '../src/domain/types'

const account = (id: string, opening = 0): Account =>
  ({ id, name: id, currencies: ['USD'], opening: { USD: opening }, order: 0, archived: false })

it('закрытие счёта списывает остаток, но не считает его расходом', async () => {
  const db = new FinanceDb('archive')
  await saveAccount(db, account('a', 700))
  await archiveAccount(db, account('a', 700))
  const operations = await db.operations.toArray()
  expect(operations).toMatchObject([{ kind: 'fix', legs: [{ amount: -700 }] }])
  expect((await db.accounts.get('a'))!.archived).toBe(true)
  expect(accountBalances([account('a', 700)], operations).get('a')!.get('USD')).toBe(0)
  expect(monthTotals(operations[0].date.slice(0, 7), operations)).toEqual({ income: 0, expense: 0 })
  // Пустой счёт закрывается без лишних записей.
  await archiveAccount(db, account('b'))
  expect(await db.operations.count()).toBe(1)
})

it('в капитале архивный счёт виден в прошлых месяцах, перевод с него баланс не меняет', () => {
  const move: Operation = { id: '1', kind: 'transfer', date: '2026-12-02', note: '', createdAt: 0, rateApprox: false, parts: [],
    legs: [{ accountId: 'old', currency: 'USD', amount: -500 }, { accountId: 'new', currency: 'USD', amount: 500 }] }
  const accounts = [{ ...account('old', 500), archived: true }, account('new')]
  const points = balanceHistory({ accounts, allAccounts: accounts, operations: [move, { ...move, id: '0', date: '2026-11-01',
    legs: [{ accountId: 'new', currency: 'USD', amount: -1 }, { accountId: 'old', currency: 'USD', amount: 1 }] }],
  base: 'USD', months: ['2026-11', '2026-12'], ratesFor: () => undefined })
  expect(points.map((p) => p.balance)).toEqual([500, 500])
  expect(points[1].change).toMatchObject({ total: 0, transfers: 0, exchange: 0 })
})
