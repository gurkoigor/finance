import { DownloadSimpleIcon, UploadSimpleIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { exportBackup, importBackup } from '../../db/backup'
import { db } from '../../db/db'
import { parseBackup, type Backup } from '../../domain/backup'
import { formatDate, today } from '../shared/dates'

/** Сохраняет копию в загрузки, возвращает имя файла. */
export async function downloadBackup(): Promise<string> {
  const file = await exportBackup(db)
  // Копия, которую нельзя восстановить, хуже, чем никакой: проверяем сразу.
  parseBackup(file)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([file], { type: 'application/json' }))
  link.download = `finance-${today()}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  await db.settings.put({ key: 'lastBackupAt', value: today() })
  return link.download
}

export function BackupSettings() {
  const [pending, setPending] = useState<Backup | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const last = useLiveQuery(async () => (await db.settings.get('lastBackupAt'))?.value)

  const report = (e: unknown) => {
    setMessage('')
    setError((e as Error).message)
  }

  const save = async () => {
    try {
      const name = await downloadBackup()
      setError('')
      setMessage(`Файл ${name} отправлен в загрузки`)
    } catch (e) {
      report(e)
    }
  }

  const open = async (file?: File) => {
    if (!file) return
    try {
      setPending(parseBackup(await file.text()))
      setError('')
      setMessage('')
    } catch (e) {
      setPending(null)
      report(e)
    }
  }

  const restore = async (backup: Backup) => {
    try {
      await importBackup(db, backup)
      setPending(null)
      setError('')
      setMessage('Данные восстановлены из файла')
    } catch (e) {
      report(e)
    }
  }

  return (
    <section>
      <h2>Резервная копия</h2>
      <div className="card group">
        <p className="muted">
          Копия в файл работает и без Dropbox. {last ? `Последняя копия: ${formatDate(last)}.` : 'Копии ещё не было.'}
        </p>
        <button type="button" className="primary with-icon" onClick={() => void save()}>
          <DownloadSimpleIcon className="glyph" weight="bold" />Сохранить копию в файл
        </button>
        <label className="file with-icon">
          <UploadSimpleIcon className="glyph" weight="bold" />Восстановить из файла
          <input type="file" accept=".json,application/json"
            onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <p className="muted"><small>Файл не зашифрован: в нём все счета и операции. Храните его там, куда нет доступа у других.</small></p>

        {pending && (
          <div className="panel">
            <p><strong>Копия от {new Date(pending.exportedAt).toLocaleDateString('ru-RU')}</strong></p>
            <p>
              Счетов: {pending.data.accounts.length}, операций: {pending.data.operations.length},
              категорий: {pending.data.categories.length}, месяцев с доходом: {pending.data.months.length}
            </p>
            <p className="error">Все данные в приложении будут заменены данными из файла.</p>
            <button type="button" className="primary" onClick={() => void restore(pending)}>Заменить данные</button>
            <button type="button" onClick={() => setPending(null)}>Отмена</button>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  )
}
