import { db } from '../db/db'
import { dropbox, LoginNeeded, type Drive } from './drive'
import { syncNow, syncState } from './sync'
import { refreshToken, type Token } from './auth'

/** Чем закончилась последняя попытка; показывается в настройках и полоской сверху. */
export interface SyncStatus {
  kind: 'ok' | 'login' | 'conflict' | 'error'
  message?: string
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

let running: Promise<void> | null = null

export function runSync(choice?: 'local' | 'remote'): Promise<void> {
  // Две синхронизации разом затёрли бы друг другу результат.
  running ??= (async () => {
    if (!(await syncState(db))) return
    // Без сети не пытаемся: изменения уйдут, когда она появится.
    if (!navigator.onLine) return
    try {
      const drive = await currentDrive()
      if (!drive) return void (await setStatus({ kind: 'login' }))
      const result = await syncNow(db, drive, choice)
      await setStatus({ kind: result === 'conflict' ? 'conflict' : 'ok' })
    } catch (e) {
      if (e instanceof LoginNeeded) await db.sync.delete('token')
      await setStatus(e instanceof LoginNeeded ? { kind: 'login' } : { kind: 'error', message: (e as Error).message })
    }
  })().finally(() => { running = null })
  return running
}
