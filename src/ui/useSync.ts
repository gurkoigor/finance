import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from '../db/db'
import { runSync, type SyncStatus } from '../sync/run'

const MESSAGES: Partial<Record<SyncStatus['kind'], string>> = {
  login: 'Dropbox: войдите снова',
  conflict: 'Dropbox: данные расходятся, выберите, что оставить',
  error: 'Dropbox: не удалось синхронизировать',
}

/** Синхронизирует при открытии, возврате в приложение и после изменений. Возвращает текст тревоги. */
export function useSync(data: unknown): string | undefined {
  useEffect(() => {
    let timer = 0
    const run = () => {
      clearTimeout(timer)
      if (document.visibilityState !== 'visible') return
      // Пока открыта форма, данные под ней не подменяются: попробуем позже.
      if (document.querySelector('.entry, .picker')) timer = window.setTimeout(run, 3000)
      else void runSync()
    }
    timer = window.setTimeout(run, 3000)
    document.addEventListener('visibilitychange', run)
    addEventListener('online', run)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', run)
      removeEventListener('online', run)
    }
  }, [data])

  return useLiveQuery(async () => {
    const kind = ((await db.sync.get('status'))?.value as SyncStatus | undefined)?.kind
    // Без подключения ошибки входа показываются только в настройках.
    return (await db.sync.get('state')) && kind ? MESSAGES[kind] : undefined
  })
}
