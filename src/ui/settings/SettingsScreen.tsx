import { useState } from 'react'
import { refreshRates, setBaseCurrency, setManualRate } from '../../db/actions'
import { db } from '../../db/db'
import type { ManualRates } from '../../domain/rates'
import type { Category, RateTable } from '../../domain/types'
import { BackupSettings } from './BackupSettings'
import { CategorySettings } from './CategorySettings'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { LockSettings } from './LockSettings'
import { SaldoImport } from './SaldoImport'
import { SyncSettings } from './SyncSettings'

declare const __BUILD__: string

interface Props {
  categories: Category[]
  base: string
  currencies: string[]
  rates?: RateTable
  manual: ManualRates
}

export function SettingsScreen({ categories, base, currencies, rates, manual }: Props) {
  const [message, setMessage] = useState('')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const shown = [...new Set([base, ...currencies])].filter((c) => c !== 'USD')

  const run = async (action: () => Promise<void>, done = '') => {
    try {
      await action()
      setMessage(done)
    } catch (e) {
      setMessage((e as Error).message)
    }
  }

  const saveRate = (currency: string) => {
    const text = drafts[currency]?.replace(/\s/g, '').replace(',', '.')
    if (text === undefined) return
    setDrafts(({ [currency]: _, ...rest }) => rest)
    void run(() => setManualRate(db, currency, text ? Number(text) : null))
  }

  return (
    <div className="settings-layout">
      <section className="card group currency-settings">
        <h2>Валюта и курсы</h2>
        <label>
          Основная валюта
          <select value={base} onChange={(e) => void run(async () => {
            await setBaseCurrency(db, e.target.value)
            await refreshRates(db)
          })}>
            {[...new Set([base, ...COMMON_CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>

        {shown.length > 0 && <details className="rates">
          <summary>
            <span>Курсы за 1 USD
              <small className="muted">
                {shown.map((c) => `${c} ${rates?.rates[c]?.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) ?? '—'}`).join(' · ')}
              </small>
            </span>
          </summary>
        {shown.map((c) => (
          <label key={c}>
            {c} {manual[c] ? '— задан вручную' : ''}
            <input inputMode="decimal" placeholder="нет курса"
              value={drafts[c] ?? String(rates?.rates[c] ?? '').replace('.', ',')}
              onChange={(e) => setDrafts({ ...drafts, [c]: e.target.value })}
              onBlur={() => saveRate(c)} />
          </label>
        ))}
        <p className="muted">Чтобы вернуть курс из сети, сотрите значение.</p>
        <button onClick={() => void run(() => refreshRates(db, true), 'Курсы обновлены')}>Обновить курсы</button>
        </details>}
        {message && <p role="status">{message}</p>}
      </section>
      <LockSettings />
      <SyncSettings />
      <SaldoImport />
      <BackupSettings />
      <CategorySettings categories={categories} />
      <p className="muted settings-version">Версия от {__BUILD__}</p>
    </div>
  )
}
