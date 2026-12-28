import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { feeId, saveWithFee } from '../src/db/actions'
import { exportBackup } from '../src/db/backup'
import { FinanceDb } from '../src/db/db'
import { parseBackup } from '../src/domain/backup'
import { accountBalances, withheldFee } from '../src/domain/ledger'
import { flowTotals } from '../src/domain/history'
import type { Account, Operation } from '../src/domain/types'

const usd = (amount: number | null) => ({ currency: 'USD', amount })

it('разница — комиссия только в одной валюте и только когда пришло меньше', () => {
  expect(withheldFee(usd(100_000), usd(99_500))).toBe(500)
  expect(withheldFee(usd(100_000), usd(100_000))).toBe(0)
  expect(withheldFee(usd(100_000), usd(100_500))).toBe(0)
  expect(withheldFee(usd(100_000), { currency: 'PLN', amount: 500 })).toBe(0)
  expect(withheldFee(usd(100_000), usd(null))).toBe(0)
  expect(withheldFee(usd(null), usd(5))).toBe(0)
})

it('удержанная комиссия: ушло 1000, пришло 995, пять в расходах; пометка есть в копии', async () => {
  const db = new FinanceDb('withheld')
  const account = (id: string): Account => ({ id, name: id, currencies: ['USD'], opening: { USD: 200_000 }, order: 0, archived: false })
  const common = { date: '2026-12-01', note: '', createdAt: 0, rateApprox: false }
  const accounts = [account('a'), account('b')]
  await db.accounts.bulkAdd(accounts)
  const move: Operation = { ...common, id: 't', kind: 'transfer', parts: [],
    legs: [{ accountId: 'a', currency: 'USD', amount: -99_500 }, { accountId: 'b', currency: 'USD', amount: 99_500 }] }
  await saveWithFee(db, move, { ...common, id: 't', kind: 'expense', withheld: 500,
    legs: [{ accountId: 'a', currency: 'USD', amount: -500 }], parts: [{ categoryId: '', amount: 500, baseAmount: 500 }] })
  const saved = await db.operations.toArray()
  const left = accountBalances(accounts, saved)
  expect([left.get('a')!.get('USD'), left.get('b')!.get('USD')]).toEqual([100_000, 299_500])
  expect(flowTotals(saved)).toEqual({ income: 0, expense: 500 })
  const copy = parseBackup(await exportBackup(db)) as { operations?: Operation[] }
  expect(JSON.stringify(copy)).toContain('"withheld":500')
  expect((await db.operations.get(feeId('t')))!.feeOf).toBe('t')
  await db.delete()
})
