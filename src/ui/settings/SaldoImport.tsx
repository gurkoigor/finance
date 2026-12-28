import { UploadSimpleIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { db } from '../../db/db'
import { importSaldo, readSaldo, type SaldoFile } from '../../db/saldo'
import { groupOf } from '../../domain/accountGroups'
import { accountBalances } from '../../domain/ledger'
import { GROUPS } from '../accounts/groups'
import { formatDate } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'
import { downloadBackup } from './BackupSettings'

/** Перенос из Saldo: сначала показывает, что в файле, и только потом заменяет данные. */
export function SaldoImport() {
  const [found, setFound] = useState<SaldoFile | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const act = async (action: () => Promise<string>) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      setMessage(await action())
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  const open = (file?: File) => file && act(async () => {
    setFound(null)
    setFound(await readSaldo(db, await file.text()))
    return ''
  })
  const replace = (data: SaldoFile) => act(async () => {
    await importSaldo(db, data)
    setFound(null)
    return `Готово: перенесено операций — ${data.operations.length}`
  })

  const balances = found && accountBalances(found.accounts, found.operations)
  const dates = found?.operations.map((o) => o.date).sort()

  return (
    <section>
      <h2>Перенос из Saldo</h2>
      <div className="card group">
        <p className="muted">Файл CSV из Saldo читается на этом устройстве и никуда не отправляется.</p>
        <label className="file with-icon">
          <UploadSimpleIcon className="glyph" weight="bold" />{busy ? 'Подождите…' : 'Выбрать файл Saldo'}
          <input type="file" accept=".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel,text/plain" disabled={busy}
            onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
        </label>

        {found && balances && (
          <div className="panel saldo-found">
            <p><strong>Операций: {found.operations.length}</strong></p>
            {dates?.length ? <p className="muted">С {formatDate(dates[0])} по {formatDate(dates.at(-1)!)}</p> : null}
            <p>Сверьте остатки с Saldo:</p>
            <ul>
              {found.accounts.filter((a) => !a.archived).map((a) => {
                const own = [...balances.get(a.id)!].filter(([, amount]) => amount !== 0)
                return (
                  <li key={a.id}>
                    <span>{a.name}<small className="muted">{GROUPS[groupOf(a)].title}</small></span>
                    <span className="amounts">
                      {own.length ? own.map(([c, amount]) => <span key={c}>{shortMoney(amount, c)}</span>) : '0'}
                    </span>
                  </li>
                )
              })}
            </ul>
            {found.accounts.some((a) => a.archived) && (
              <p className="muted">В архиве: {found.accounts.filter((a) => a.archived).map((a) => a.name).join(', ')}</p>
            )}
            {found.approx > 0 && (
              <p className="error">Курсы на прошлые даты не загрузились, операций по сегодняшнему курсу: {found.approx}. Лучше повторить с интернетом.</p>
            )}
            <p className="error">{found.first
              ? 'Всё, что сейчас есть в приложении, будет удалено: счета, операции, категории, бюджеты и цели. Вместо них появятся данные из файла.'
              : 'Все счета и операции в приложении будут заменены данными из файла. Бюджеты, цели и категории останутся.'}</p>
            <button type="button" disabled={busy}
              onClick={() => void act(async () => `Файл ${await downloadBackup()} отправлен в загрузки`)}>Сначала сохранить копию</button>
            <button type="button" className="primary" disabled={busy} onClick={() => void replace(found)}>Заменить данные</button>
            <button type="button" disabled={busy} onClick={() => setFound(null)}>Отмена</button>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  )
}
