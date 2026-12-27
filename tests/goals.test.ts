import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { deleteAccount, saveAccount, saveGoal } from '../src/db/actions'
import { exportBackup, importBackup } from '../src/db/backup'
import { FinanceDb } from '../src/db/db'
import { parseBackup } from '../src/domain/backup'
import { goalProgress } from '../src/domain/goals'
import type { Goal } from '../src/domain/types'

const goal: Goal = { id: 'g', name: 'Отпуск', target: 100_000, currency: 'USD', saved: 40_000, order: 0 }

describe('цели', () => {
  it('остаток и сколько откладывать в месяц', () => {
    const p = goalProgress({ ...goal, deadline: '2027-02' }, new Map(), undefined, '2026-12')
    expect(p).toMatchObject({ saved: 40_000, left: 60_000, share: 0.4, perMonth: 20_000, overdue: false })
    expect(goalProgress({ ...goal, deadline: '2026-11' }, new Map(), undefined, '2026-12').overdue).toBe(true)
    expect(goalProgress({ ...goal, saved: 120_000 }, new Map(), undefined, '2026-12')).toMatchObject({ done: true, left: 0, share: 1 })
  })
  it('берёт остаток привязанного счёта по курсу', () => {
    const balances = new Map([['a', new Map([['EUR', 50_000]])]])
    const rates = { date: '2026-12-27', base: 'USD', source: 'manual' as const, rates: { EUR: 0.5 } }
    expect(goalProgress({ ...goal, accountId: 'a' }, balances, rates, '2026-12').saved).toBe(100_000)
    expect(goalProgress({ ...goal, accountId: 'a' }, balances, undefined, '2026-12').saved).toBeNull()
  })
  it('один счёт — одна цель, удаление счёта отвязывает, копия хранит цели', async () => {
    const db = new FinanceDb('goals')
    await saveAccount(db, { id: 'a', name: 'Копилка', currencies: ['USD'], opening: {}, order: 0, archived: false })
    await saveGoal(db, { ...goal, accountId: 'a' })
    await expect(saveGoal(db, { ...goal, id: 'h', accountId: 'a' })).rejects.toThrow('уже привязан')
    await expect(saveGoal(db, { ...goal, target: 0 })).rejects.toThrow()

    const copy = await exportBackup(db)
    const other = new FinanceDb('goals-copy')
    await importBackup(other, parseBackup(copy))
    expect(await other.goals.count()).toBe(1)

    // Копии, сделанные до появления целей, открываются.
    const old = JSON.parse(copy)
    old.version = 1
    delete old.data.goals
    expect(parseBackup(JSON.stringify(old)).data.goals).toEqual([])

    await deleteAccount(db, 'a')
    expect((await db.goals.get('g'))?.accountId).toBeUndefined()
    await db.delete()
    await other.delete()
  })
})
