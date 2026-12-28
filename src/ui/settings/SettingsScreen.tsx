import { useState } from 'react'
import { refreshRates, setBaseCurrency } from '../../db/actions'
import { db } from '../../db/db'
import type { Category, RateTable } from '../../domain/types'
import { BackupSettings } from './BackupSettings'
import { CategorySettings } from './CategorySettings'
import { formatDate } from '../shared/dates'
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
}

export function SettingsScreen({ categories, base, currencies, rates }: Props) {
  const [message, setMessage] = useState('')
  const shown = [...new Set([base, ...currencies])].filter((c) => c !== 'USD')

  const run = async (action: () => Promise<void>) => {
    try {
      await action()
      setMessage('')
    } catch (e) {
      setMessage((e as Error).message)
    }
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

        {shown.length > 0 && (
          <p className="muted">
            1 USD = {shown.map((c) => `${rates?.rates[c]?.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) ?? 'нет курса'} ${c}`).join(' · ')}
            <br />Курсы обновляются сами{rates?.date ? `, последние — на ${formatDate(rates.date)}` : ''}.
          </p>
        )}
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
