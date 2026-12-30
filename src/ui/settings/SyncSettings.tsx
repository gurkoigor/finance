import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowsClockwiseIcon, CheckCircleIcon, QrCodeIcon } from '@phosphor-icons/react'
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { db } from '../../db/db'
import { signIn } from '../../sync/auth'
import { DROPBOX_APP_KEY } from '../../sync/config'
import { acceptInvite, createInvite } from '../../sync/invite'
import { currentDrive, isSyncing, runSync, signedIn, watchSyncing, type SyncOutcome, type SyncStatus } from '../../sync/run'
import { connect, isGuest, syncState, untouched } from '../../sync/sync'
import { InviteCode } from './InviteCode'
import { ScanCode } from './ScanCode'

const RESULTS: Partial<Record<NonNullable<SyncOutcome>, string>> = {
  same: 'Готово: изменений нет, всё совпадает',
  uploaded: 'Готово: ваши изменения отправлены',
  downloaded: 'Готово: загружены изменения с другого устройства',
  merged: 'Готово: изменения с обоих устройств объединены',
}

export function SyncSettings() {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')
  const [scanning, setScanning] = useState(false)
  /** Считанный код ждёт PIN. */
  const [invite, setInvite] = useState('')
  /** Код, который показан на этом телефоне. */
  const [shown, setShown] = useState('')
  const syncing = useSyncExternalStore(watchSyncing, isSyncing)
  const info = useLiveQuery(async () => {
    return {
      state: await syncState(db),
      signedIn: await signedIn(),
      guest: await isGuest(db),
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
    setResult('')
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  const sync = async (choice?: 'local' | 'remote') => {
    // Быстрая синхронизация заняла бы доли секунды: держим значок, чтобы её было видно.
    const [outcome] = await Promise.all([runSync(choice), new Promise((done) => setTimeout(done, 700))])
    if (outcome === 'offline') throw new Error('Нет интернета. Изменения уйдут сами, когда он появится.')
    setResult((outcome && RESULTS[outcome]) ?? '')
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{4}$/.test(password)) return setError('PIN — 4 цифры')
    if (!existing && password !== repeat) return setError('PIN не совпадает')
    void act(async () => {
      await connect(db, (await currentDrive())!, password)
      setPassword('')
      setRepeat('')
      await sync()
    })
  }

  const guest = !!info?.guest
  const join = (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{4}$/.test(password)) return setError('PIN — 4 цифры')
    void act(async () => {
      if (!guest && !(await untouched(db)) && !confirm('Данные на этом телефоне заменятся общей базой. Продолжить?')) return
      await acceptInvite(db, invite, password)
      setPassword('')
      setInvite('')
      await sync()
    })
  }

  const disconnect = () => act(async () => {
    if (confirm('Отключить синхронизацию? Данные на этом устройстве и общая база останутся.')) await db.sync.clear()
  })

  if (!info) return null
  const { state, signedIn: entered, status } = info
  const working = busy || syncing
  const checked = status?.checkedAt ?? state?.syncedAt
  const spinner = <ArrowsClockwiseIcon className="glyph spin" weight="bold" aria-hidden="true" />

  const scanButton = (className: string) => (
    <button type="button" className={className} onClick={() => setScanning(true)}>
      <QrCodeIcon className="glyph" weight="bold" aria-hidden="true" />Подключиться по коду
    </button>
  )

  return (
    <section className="block">
      <div className="card group">
        {!DROPBOX_APP_KEY ? (
          <p className="muted">Ещё не настроено: нужен App key приложения Dropbox.</p>
        ) : !crypto.subtle ? (
          <p className="muted">Работает только по защищённому адресу (https).</p>
        ) : invite ? (
          <form onSubmit={join}>
            <p className="muted">Код считан. Введите PIN общей базы: его знает тот, кто показал код. Здесь её можно будет только смотреть.</p>
            <label>PIN
              <input type="password" inputMode="numeric" maxLength={4} autoComplete="off" value={password}
                onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button className="primary" disabled={busy}>{busy ? <>{spinner}Подключаю…</> : 'Подключить'}</button>
            <button type="button" disabled={busy} onClick={() => { setInvite(''); setError('') }}>Отмена</button>
          </form>
        ) : !entered && guest ? (
          <>
            <p className="muted">Доступ к общей базе закрыт. Попросите показать новый код.</p>
            {scanButton('primary with-icon')}
          </>
        ) : !entered ? (
          <>
            <p className="muted">
              {state ? 'Dropbox отключил доступ. Войдите снова.'
                : 'Одни и те же данные на всех ваших устройствах. Общий файл лежит в вашем Dropbox и зашифрован.'}
            </p>
            <button type="button" className="primary" onClick={() => void act(signIn)}>Войти в Dropbox</button>
            {!state && (
              <>
                <p className="muted">Нужно только смотреть чужую базу? Dropbox не нужен.</p>
                {scanButton('with-icon')}
              </>
            )}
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
            <button className="primary" disabled={busy || existing === undefined}>
              {busy ? <>{spinner}Подключаю…</> : 'Подключить'}
            </button>
          </form>
        ) : status?.kind === 'conflict' ? (
          <>
            {working && <p className="sync-note">{spinner}Синхронизирую…</p>}
            <p className="error">Здесь и в общей базе разные данные. Какие оставить? Другие будут заменены.</p>
            {!guest && (
              <button type="button" disabled={busy} onClick={() => void act(() => sync('local'))}>
                Оставить с этого устройства
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => void act(() => sync('remote'))}>
              Взять из общей базы
            </button>
          </>
        ) : (
          <>
            <p className="muted">
              {guest && 'Общая база, только просмотр. '}
              {checked ? `Синхронизировано ${new Date(checked).toLocaleString('ru-RU')}.` : 'Ещё не синхронизировано.'}
            </p>
            <button type="button" className="primary" disabled={working} aria-busy={working} onClick={() => void act(() => sync())}>
              {working ? <>{spinner}{guest ? 'Обновляю…' : 'Синхронизирую…'}</> : guest ? 'Обновить сейчас' : 'Синхронизировать сейчас'}
            </button>
          </>
        )}
        <p className="sync-note done" role="status">
          {result && !working && <><CheckCircleIcon className="glyph" weight="fill" aria-hidden="true" />{result}</>}
        </p>
        {state && <button type="button" disabled={working} onClick={() => void disconnect()}>Отключить</button>}
        {!working && (error || status?.kind === 'error') && <p className="error" role="alert">{error || status?.message}</p>}
      </div>
      {entered && state && !guest && status?.kind !== 'conflict' && (
        <div className="card group">
          <h2>Показать базу близкому</h2>
          {shown ? (
            <>
              <InviteCode text={shown} />
              <p className="muted">
                На другом телефоне: Настройки → Общая база → «Подключиться по коду». После кода спросит PIN этой базы.
              </p>
              <p className="muted">Показывайте код только тому, кому доверяете: он открывает все данные.</p>
              <button type="button" onClick={() => setShown('')}>Скрыть код</button>
            </>
          ) : (
            <>
              <p className="muted">На другом телефоне будут видны все счета, операции и цели. Изменить их там нельзя.</p>
              <button type="button" className="with-icon" onClick={() => void act(async () => setShown(await createInvite(db)))}>
                <QrCodeIcon className="glyph" weight="bold" aria-hidden="true" />Показать код
              </button>
            </>
          )}
        </div>
      )}
      {scanning && <ScanCode onClose={() => setScanning(false)}
        onFound={(text) => { setScanning(false); setInvite(text); setError('') }} />}
    </section>
  )
}
