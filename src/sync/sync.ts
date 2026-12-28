import { exportBackup, importBackup } from '../db/backup'
import type { FinanceDb } from '../db/db'
import { parseBackup, type BackupData } from '../domain/backup'
import { decrypt, deriveKey, encrypt, ITERATIONS, newSalt, parseEnvelope } from './crypto'
import type { Drive } from './drive'

/** Что это устройство знает о файле на Диске. В резервную копию не попадает. */
export interface SyncState {
  key: CryptoKey
  salt: string
  iterations: number
  /** Версия файла и отпечаток своих данных на момент последней синхронизации. */
  rev?: string
  hash?: string
  syncedAt?: string
}

export type SyncResult = 'same' | 'uploaded' | 'downloaded' | 'conflict'

export const syncState = async (db: FinanceDb) =>
  (await db.sync.get('state'))?.value as SyncState | undefined

/** Отпечаток того, что ввёл человек: курсы и даты копий не считаются изменением. */
async function fingerprint(json: string): Promise<string> {
  const { data } = JSON.parse(json) as { data: BackupData }
  const own = {
    ...data,
    rates: [],
    // Пустой список не меняет отпечаток: иначе после обновления оба устройства «изменились» бы разом.
    goals: data.goals.length ? data.goals : undefined,
    // manualRates больше не нужны, но без них отпечаток сменился бы на всех устройствах сразу и вышел бы конфликт.
    settings: data.settings.filter((s) => (s as { key: string }).key === 'baseCurrency'
      || (s as { key: string }).key === 'manualRates'),
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(own)))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

const untouched = async (db: FinanceDb) =>
  !(await db.accounts.count()) && !(await db.operations.count()) &&
  !(await db.months.count()) && !(await db.categoryPlans.count()) && !(await db.goals.count())

/** Запоминает ключ. Если файл уже есть, пароль должен к нему подходить. */
export async function connect(db: FinanceDb, drive: Drive, password: string, iterations = ITERATIONS): Promise<void> {
  const remote = await drive.find()
  const envelope = remote && parseEnvelope(await drive.read())
  const salt = envelope?.salt ?? newSalt()
  const rounds = envelope?.iterations ?? iterations
  const key = await deriveKey(password, salt, rounds)
  if (envelope) await decrypt(envelope, key)
  await db.sync.put({ key: 'state', value: { key, salt, iterations: rounds } satisfies SyncState })
}

/**
 * Сравнивает обе стороны с прошлым разом. Изменилась одна — переносит её на другую;
 * изменились обе — ничего не трогает и ждёт выбора человека.
 */
export async function syncNow(db: FinanceDb, drive: Drive, choice?: 'local' | 'remote'): Promise<SyncResult> {
  const state = await syncState(db)
  if (!state) throw new Error('Синхронизация не подключена')
  const remote = await drive.find()
  const local = await exportBackup(db)
  const hash = await fingerprint(local)
  const remoteChanged = !!remote && remote.rev !== state.rev
  const localChanged = hash !== state.hash

  const done = async (rev: string, own: string) => {
    await db.sync.put({ key: 'state', value: { ...state, rev, hash: own, syncedAt: new Date().toISOString() } })
  }
  const upload = async (): Promise<SyncResult> => {
    const written = await drive.write(remote, await encrypt(local, state.key, state.salt, state.iterations))
    await done(written.rev, hash)
    return 'uploaded'
  }
  const download = async (): Promise<SyncResult> => {
    const backup = parseBackup(await decrypt(parseEnvelope(await drive.read()), state.key))
    // Пока файл скачивался, здесь могли что-то ввести: тогда это уже выбор, а не замена.
    if (choice !== 'remote' && (await fingerprint(await exportBackup(db))) !== hash) return 'conflict'
    await importBackup(db, backup)
    await done(remote!.rev, await fingerprint(await exportBackup(db)))
    return 'downloaded'
  }

  if (!remote) return upload()
  if (choice === 'local') return upload()
  if (choice === 'remote') return download()
  if (!remoteChanged) return localChanged ? upload() : 'same'
  if (state.hash ? !localChanged : await untouched(db)) return download()
  return 'conflict'
}
