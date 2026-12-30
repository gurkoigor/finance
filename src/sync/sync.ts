import { exportBackup, replaceData } from '../db/backup'
import type { FinanceDb } from '../db/db'
import { parseBackup, type Backup, type BackupData } from '../domain/backup'
import { baseCurrencyOf, mergeData, sameData } from '../domain/merge'
import { decrypt, deriveKey, encrypt, ITERATIONS, newSalt, parseEnvelope } from './crypto'
import { FileChanged, type Drive } from './drive'

/** Что это устройство знает о файле на Диске. В резервную копию не попадает. */
export interface SyncState {
  key: CryptoKey
  salt: string
  iterations: number
  /** Версия файла и отпечаток своих данных на момент последней синхронизации. */
  rev?: string
  hash?: string
  syncedAt?: string
  /** Данные на тот момент: с ними сравниваются обе стороны, чтобы понять, кто что изменил. */
  base?: BackupData
}

export type SyncResult = 'same' | 'uploaded' | 'downloaded' | 'merged' | 'conflict'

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

/** Подключён по коду: база здесь только для просмотра, обратно ничего не отправляется. */
export const isGuest = async (db: FinanceDb) => !!(await db.sync.get('guest'))

/** Человек здесь ещё ничего не вводил. */
export const untouched = async (db: FinanceDb) =>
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

/** Сколько раз подряд начинать заново, если во время синхронизации что-то ввели здесь или на другом телефоне. */
const ATTEMPTS = 5

/**
 * Сравнивает обе стороны с прошлым разом. Изменилась одна — переносит её на другую, изменились обе — складывает
 * записи по одной, см. mergeData. Спрашивает человека, только когда общей прошлой версии нет: на двух
 * устройствах вели разный учёт, и сложить их значит задвоить счета.
 */
export async function syncNow(db: FinanceDb, drive: Drive, choice?: 'local' | 'remote'): Promise<SyncResult> {
  let received: SyncResult | undefined
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const state = await syncState(db)
    if (!state) throw new Error('Синхронизация не подключена')
    const guest = await isGuest(db)
    if (guest) choice = 'remote'
    const remote = await drive.find()
    if (!remote && guest) throw new Error('Общей базы пока нет. Попросите владельца включить синхронизацию.')
    const local = await exportBackup(db)
    const own = (JSON.parse(local) as Backup).data
    const hash = await fingerprint(local)
    const localChanged = hash !== state.hash
    const save = (next: Partial<SyncState>) =>
      db.sync.put({ key: 'state', value: { ...state, ...next, syncedAt: new Date().toISOString() } })

    if (!remote || choice === 'local' || (!guest && remote.rev === state.rev && localChanged)) {
      try {
        const { rev } = await drive.write(remote, await encrypt(local, state.key, state.salt, state.iterations))
        await save({ rev, hash, base: own })
      } catch (e) {
        // Другой телефон записал раньше: забираем его изменения и пробуем снова.
        if (e instanceof FileChanged) continue
        throw e
      }
      return received ? 'merged' : 'uploaded'
    }
    if (remote.rev === state.rev && !(guest && localChanged)) {
      if (!state.base) await save({ base: own })
      return received ?? 'same'
    }

    const theirs = parseBackup(await decrypt(parseEnvelope(await drive.read()), state.key))
    // Своих правок нет или они не нужны — исходной версией служит то, что сейчас здесь.
    const plain = choice === 'remote' || sameData(own, theirs.data)
      || (state.hash === undefined ? await untouched(db) : !localChanged)
    const base = plain ? own : state.base
    if (!base) return 'conflict'
    // Суммы в операциях записаны в основной валюте: разные складывать нельзя.
    if (base !== own && baseCurrencyOf(own) !== baseCurrencyOf(theirs.data)) return 'conflict'
    const merged = parseBackup(JSON.stringify({ ...theirs, data: mergeData(base, own, theirs.data) }))
    // Пока файл скачивался, здесь могли что-то ввести: тогда складываем ещё раз, уже с этим.
    if (!(await replaceData(db, own, merged))) continue
    choice = undefined
    const mine = !guest && !sameData(merged.data, theirs.data)
    // Пустой отпечаток — здесь есть то, чего нет в файле: следующий круг это отправит.
    await save({ rev: remote.rev, hash: mine ? '' : await fingerprint(await exportBackup(db)), base: theirs.data })
    received = mine ? 'merged' : received ?? 'downloaded'
  }
  throw new Error('Данные всё время меняются. Попробуйте ещё раз.')
}
