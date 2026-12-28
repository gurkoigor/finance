import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type FormEvent } from 'react'
import { db } from '../../db/db'
import { signIn } from '../../sync/auth'
import { DROPBOX_APP_KEY } from '../../sync/config'
import { currentDrive, runSync, signedIn, type SyncStatus } from '../../sync/run'
import { connect, syncState } from '../../sync/sync'

export function SyncSettings() {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const info = useLiveQuery(async () => {
    return {
      state: await syncState(db),
      signedIn: await signedIn(),
      status: (await db.sync.get('status'))?.value as SyncStatus | undefined,
    }
  })
  // Есть ли уже файл: тогда пароль вводят один раз, а не придумывают.
  const [existing, setExisting] = useState<boolean>()
  const needPassword = !!info?.signedIn && !info.state
  useEffect(() => {
    if (!needPassword) return setExisting(undefined)
    currentDrive()
      .then(async (drive) => setExisting(!!(await drive?.find())))
      .catch((e: Error) => setError(e.message))
  }, [needPassword])

  const act = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{4}$/.test(password)) return setError('PIN — 4 цифры')
    if (!existing && password !== repeat) return setError('PIN не совпадает')
    void act(async () => {
      await connect(db, (await currentDrive())!, password)
      setPassword('')
      setRepeat('')
      await runSync()
    })
  }

  const disconnect = () => act(async () => {
    if (confirm('Отключить Dropbox? Данные на устройстве и файл в Dropbox останутся.')) await db.sync.clear()
  })

  if (!info) return null
  const { state, signedIn: entered, status } = info

  return (
    <section>
      <h2>Синхронизация с Dropbox</h2>
      <div className="card group">
        {!DROPBOX_APP_KEY ? (
          <p className="muted">Ещё не настроено: нужен App key приложения Dropbox.</p>
        ) : !crypto.subtle ? (
          <p className="muted">Работает только по защищённому адресу (https).</p>
        ) : !entered ? (
          <>
            <p className="muted">
              {state ? 'Dropbox отключил доступ. Войдите снова.'
                : 'Одни и те же данные на телефоне и компьютере. Файл в Dropbox зашифрован.'}
            </p>
            <button type="button" className="primary" onClick={() => void act(signIn)}>Войти в Dropbox</button>
          </>
        ) : !state ? (
          <form onSubmit={submit}>
            <p className="muted">
              {existing ? 'В Dropbox уже есть ваш файл. Введите его PIN.'
                : 'Придумайте PIN из 4 цифр. Восстановить его нельзя.'}
            </p>
            <label>PIN
              <input type="password" inputMode="numeric" maxLength={4} autoComplete="off" value={password}
                onChange={(e) => setPassword(e.target.value)} />
            </label>
            {existing === false && (
              <label>PIN ещё раз
                <input type="password" inputMode="numeric" maxLength={4} autoComplete="off" value={repeat}
                  onChange={(e) => setRepeat(e.target.value)} />
              </label>
            )}
            <button className="primary" disabled={busy || existing === undefined}>Подключить</button>
          </form>
        ) : status?.kind === 'conflict' ? (
          <>
            <p className="error">Данные изменились и здесь, и в Dropbox. Какие оставить? Другие будут заменены.</p>
            <button type="button" disabled={busy} onClick={() => void act(() => runSync('local'))}>
              Оставить с этого устройства
            </button>
            <button type="button" disabled={busy} onClick={() => void act(() => runSync('remote'))}>
              Взять из Dropbox
            </button>
          </>
        ) : (
          <>
            <p className="muted">
              {state.syncedAt ? `Синхронизировано ${new Date(state.syncedAt).toLocaleString('ru-RU')}.` : 'Ещё не синхронизировано.'}
            </p>
            <button type="button" className="primary" disabled={busy} onClick={() => void act(() => runSync())}>
              Синхронизировать сейчас
            </button>
          </>
        )}
        {state && <button type="button" onClick={() => void disconnect()}>Отключить</button>}
        {(error || status?.kind === 'error') && <p className="error" role="alert">{error || status?.message}</p>}
      </div>
    </section>
  )
}
