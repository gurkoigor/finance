import { db } from '../db/db'
import { dropbox, LoginNeeded, type Drive } from './drive'
import { syncNow, syncState, type SyncResult } from './sync'
import { refreshToken, type Token } from './auth'

/** Чем закончилась последняя попытка; показывается в настройках и полоской сверху. */
export interface SyncStatus {
  kind: 'ok' | 'login' | 'conflict' | 'error'
  message?: string
  /** Когда последний раз сверились с Dropbox, даже если менять было нечего. */
  checkedAt?: string
}

/** null — входа нет. Просроченный доступ продлевается сам. */
export async function currentDrive(): Promise<Drive | null> {
  let token = (await db.sync.get('token'))?.value as Token | undefined
  if (!token) return null
  if (token.expires < Date.now() + 60_000) {
    const next = await refreshToken(token)
    if (!next) {
      await db.sync.delete('token')
      return null
    }
    await db.sync.put({ key: 'token', value: next })
    token = next
  }
  return dropbox(token.access)
}

export const signedIn = async () => !!(await db.sync.get('token'))

export const setStatus = (status: SyncStatus) => db.sync.put({ key: 'status', value: status })

/** Без входа, без сети или с ошибкой результата нет: причина — в статусе. */
export type SyncOutcome = SyncResult | 'offline' | undefined

let running: Promise<SyncOutcome> | null = null
const watchers = new Set<() => void>()
const changed = () => watchers.forEach((tell) => tell())
/** Идёт ли синхронизация прямо сейчас, в том числе начатая сама. Для useSyncExternalStore. */
export const isSyncing = () => !!running
export function watchSyncing(tell: () => void) {
  watchers.add(tell)
  return () => void watchers.delete(tell)
}

const reason = (e: Error) =>
  e.name === 'TimeoutError' || (e instanceof TypeError && /fetch|load|network/i.test(e.message))
    ? 'Нет связи с общей базой. Проверьте интернет и попробуйте ещё раз.' : e.message

export function runSync(choice?: 'local' | 'remote'): Promise<SyncOutcome> {
  // Две синхронизации разом затёрли бы друг другу результат.
  if (running) return running
  running = (async (): Promise<SyncOutcome> => {
    if (!(await syncState(db))) return
    // Без сети не пытаемся: изменения уйдут, когда она появится.
    if (!navigator.onLine) return 'offline'
    try {
      const drive = await currentDrive()
      if (!drive) {
        await setStatus({ kind: 'login' })
        return
      }
      const result = await syncNow(db, drive, choice)
      await setStatus(result === 'conflict' ? { kind: 'conflict' } : { kind: 'ok', checkedAt: new Date().toISOString() })
      return result
    } catch (e) {
      if (e instanceof LoginNeeded) await db.sync.delete('token')
      await setStatus(e instanceof LoginNeeded ? { kind: 'login' } : { kind: 'error', message: reason(e as Error) })
    }
  })().finally(() => {
    running = null
    changed()
  })
  changed()
  return running
}
