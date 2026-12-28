import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { exportBackup, importBackup } from '../src/db/backup'
import { saveAccount, setCategoryPlan, setMonthAmount } from '../src/db/actions'
import { FinanceDb } from '../src/db/db'
import { parseBackup } from '../src/domain/backup'

async function filled(name: string) {
  const db = new FinanceDb(name)
  await saveAccount(db, { id: 'a', name: 'Карта', currencies: ['USD'], opening: { USD: 500 }, order: 0, archived: false })
  await db.saveOperation({
    id: 'o', kind: 'expense', date: '2026-12-05', note: 'кофе', createdAt: 1, rateApprox: false,
    legs: [{ accountId: 'a', currency: 'USD', amount: -300 }],
    parts: [{ categoryId: 'category-0', amount: 300, baseAmount: 300 }],
  })
  await setCategoryPlan(db, 'category-0', '2026-12', 1000)
  await setMonthAmount(db, '2026-12', 'expectedIncome', 5000)
  // Ручных курсов больше нет, но копии с ними должны открываться.
  await db.settings.put({ key: 'manualRates', value: '{"UAH":44.5}' })
  return db
}

describe('резервная копия', () => {
  it('восстанавливает всё в пустое приложение', async () => {
    const source = await filled('backup-source')
    const file = await exportBackup(source)
    const target = new FinanceDb('backup-target')
    await importBackup(target, parseBackup(file))
    expect(JSON.parse(await exportBackup(target)).data).toEqual(JSON.parse(file).data)
    await source.delete()
    await target.delete()
  })

  it('не принимает чужие и повреждённые файлы', async () => {
    const db = await filled('backup-broken')
    const good = JSON.parse(await exportBackup(db))
    const broken = (change: (copy: typeof good) => void) => {
      const copy = structuredClone(good)
      change(copy)
      return JSON.stringify(copy)
    }
    expect(() => parseBackup('не json')).toThrow('не файл')
    expect(() => parseBackup('{"a":1}')).toThrow('не файл')
    expect(() => parseBackup(broken((c) => { c.version = 3 }))).toThrow('другой версией')
    expect(() => parseBackup(broken((c) => { delete c.data.months }))).toThrow('ожидаемый доход')
    expect(() => parseBackup(broken((c) => { c.data.operations[0].parts[0].amount = '3' }))).toThrow('операции')
    expect(() => parseBackup(broken((c) => { c.data.operations[0].legs[0].accountId = 'x' }))).toThrow('счёт не найден')
    await db.delete()
  })

  it('при сбое восстановления оставляет прежние данные', async () => {
    const db = await filled('backup-atomic')
    const backup = parseBackup(await exportBackup(db))
    backup.data.budgets = [backup.data.budgets[0], backup.data.budgets[0]]
    await expect(importBackup(db, backup)).rejects.toThrow()
    expect(await db.operations.count()).toBe(1)
    expect(await db.budgets.count()).toBe(4)
    await db.delete()
  })
})
