import { BACKUP_VERSION, type Backup, type BackupData } from '../domain/backup'
import { ensureRestBudget, type FinanceDb } from './db'

const TABLES: (keyof BackupData)[] = [
  'accounts', 'operations', 'categories', 'budgets', 'allocations', 'categoryPlans', 'months', 'rates', 'settings', 'goals',
]

export async function exportBackup(db: FinanceDb, now = new Date()): Promise<string> {
  // Одна транзакция чтения: копия не может захватить половину изменения.
  const data = await db.transaction('r', TABLES.map((t) => db.table(t)), async () =>
    Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db.table(t).toArray()]))))
  const backup: Backup = { app: 'finance', version: BACKUP_VERSION, exportedAt: now.toISOString(), data: data as unknown as BackupData }
  return JSON.stringify(backup, null, 1)
}

/** Заменяет все данные содержимым копии. При любой ошибке прежние данные остаются. */
export async function importBackup(db: FinanceDb, backup: Backup): Promise<void> {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const name of TABLES) {
      await db.table(name).clear()
      await db.table(name).bulkAdd(backup.data[name])
    }
    // В копиях, сделанных раньше, «Остального» ещё нет.
    await ensureRestBudget((name) => db.table(name))
  })
}
