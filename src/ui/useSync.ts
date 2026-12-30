import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from '../db/db'
import { runSync, signedIn, type SyncStatus } from '../sync/run'

const MESSAGES: Partial<Record<SyncStatus['kind'], string>> = {
  login: 'Общая база: нужно подключиться снова',
  conflict: 'Общая база: данные расходятся, выберите, что оставить',
  error: 'Общая база: не удалось обновить',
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
    // Пока приложение открыто, записи с другого телефона приходят сами.
    const poll = window.setInterval(() => void signedIn().then((yes) => yes && run()), 60_000)
    document.addEventListener('visibilitychange', run)
    addEventListener('online', run)
    return () => {
      clearTimeout(timer)
      clearInterval(poll)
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
