import { SYNC_PATH } from './config'

export interface RemoteFile {
  /** Версия файла: меняется при каждой записи. */
  rev: string
}

export interface Drive {
  find(): Promise<RemoteFile | null>
  read(): Promise<string>
  /** previous — версия, поверх которой пишем; если файл успели изменить, запись отклоняется. */
  write(previous: RemoteFile | null, content: string): Promise<RemoteFile>
}

export class LoginNeeded extends Error {
  constructor() {
    super('Нужно снова войти в Dropbox')
  }
}

/** Файл успели изменить с другого устройства. */
export class FileChanged extends Error {
  constructor() {
    super('Данные только что изменили на другом телефоне. Попробуйте ещё раз.')
  }
}

export function dropbox(token: string, fetchFn: typeof fetch = (...args) => fetch(...args)): Drive {
  const call = async (url: string, headers: Record<string, string>, body?: string) => {
    const res = await fetchFn(url, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { ...headers, Authorization: `Bearer ${token}` },
      body,
      signal: AbortSignal.timeout(30_000),
    })
    if (res.status === 401) throw new LoginNeeded()
    return res
  }
  const failed = async (res: Response) => {
    const summary = ((await res.json().catch(() => ({}))) as { error_summary?: string }).error_summary ?? ''
    return { summary, error: new Error(`Dropbox ответил ${res.status} ${summary}`.trim()) }
  }

  return {
    async find() {
      const res = await call('https://api.dropboxapi.com/2/files/get_metadata',
        { 'Content-Type': 'application/json' }, JSON.stringify({ path: SYNC_PATH }))
      if (res.ok) return { rev: ((await res.json()) as RemoteFile).rev }
      const { summary, error } = await failed(res)
      if (res.status === 409 && summary.startsWith('path/not_found')) return null
      throw error
    },
    async read() {
      const res = await call('https://content.dropboxapi.com/2/files/download',
        { 'Dropbox-API-Arg': JSON.stringify({ path: SYNC_PATH }) })
      if (!res.ok) throw (await failed(res)).error
      return res.text()
    },
    async write(previous, content) {
      const mode = previous ? { '.tag': 'update', update: previous.rev } : 'add'
      const res = await call('https://content.dropboxapi.com/2/files/upload', {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': JSON.stringify({ path: SYNC_PATH, mode, autorename: false, mute: true }),
      }, content)
      if (!res.ok) {
        const { summary, error } = await failed(res)
        throw res.status === 409 && summary.startsWith('path/conflict') ? new FileChanged() : error
      }
      return { rev: ((await res.json()) as RemoteFile).rev }
    },
  }
}
