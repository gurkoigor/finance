import { CloudIcon, CoinsIcon, DownloadSimpleIcon, FileCsvIcon, LockIcon, SquaresFourIcon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { refreshRates, setBaseCurrency } from '../../db/actions'
import { db } from '../../db/db'
import type { Category, RateTable } from '../../domain/types'
import { readLock } from '../../lock/lock'
import type { SyncStatus } from '../../sync/run'
import { syncState } from '../../sync/sync'
import { BackupSettings } from './BackupSettings'
import { CategorySettings } from './CategorySettings'
import { formatDate } from '../shared/dates'
import { COMMON_CURRENCIES } from '../shared/currencies'
import { useViewer } from '../shared/viewer'
import { Menu } from '../shared/Menu'
import { LockSettings } from './LockSettings'
import { SaldoImport } from './SaldoImport'
import { SyncSettings } from './SyncSettings'

declare const __BUILD__: string

export const SETTINGS = {
  categories: 'Категории', lock: 'Вход по PIN', sync: 'Общая база', backup: 'Резервная копия', saldo: 'Перенос из Saldo',
} as const
export type Setting = keyof typeof SETTINGS

interface Props {
  setting?: Setting
  onOpen: (setting: Setting) => void
  categories: Category[]
  base: string
  currencies: string[]
  rates?: RateTable
}

/** Настройки: короткое меню с текущими значениями, по нажатию — своя страница. */
export function SettingsScreen({ setting, onOpen, categories, base, currencies, rates }: Props) {
  // На телефоне для просмотра остались только свои настройки этого устройства.
  const viewer = useViewer()
  if (viewer && setting !== 'lock' && setting !== 'sync') return <ViewerMenu onOpen={onOpen} />
  if (setting === 'categories') return <CategorySettings categories={categories} />
  if (setting === 'lock') return <LockSettings />
  if (setting === 'sync') return <SyncSettings />
  if (setting === 'backup') return <BackupSettings />
  if (setting === 'saldo') return <SaldoImport />
  return <SettingsMenu {...{ onOpen, categories, base, currencies, rates }} />
}

function ViewerMenu({ onOpen }: Pick<Props, 'onOpen'>) {
  return (
    <>
      <section className="block">
        <Menu onOpen={(key) => onOpen(key as Setting)} items={[
          { key: 'sync', name: SETTINGS.sync, icon: CloudIcon, hue: 'blue', value: 'Просмотр' },
          { key: 'lock', name: SETTINGS.lock, icon: LockIcon, hue: 'indigo', value: readLock() ? 'Включён' : 'Выключен' },
        ]} />
      </section>
      <p className="muted settings-version">Версия от {__BUILD__}</p>
    </>
  )
}

function SettingsMenu({ onOpen, categories, base, currencies, rates }: Omit<Props, 'setting'>) {
  const [error, setError] = useState('')
  const shown = [...new Set([base, ...currencies])].filter((c) => c !== 'USD')
  const info = useLiveQuery(async () => ({
    connected: !!(await syncState(db)),
    status: ((await db.sync.get('status'))?.value as SyncStatus | undefined)?.kind,
    backup: (await db.settings.get('lastBackupAt'))?.value,
  }))
  const trouble = !!info?.connected && !!info.status && info.status !== 'ok'

  const changeBase = async (currency: string) => {
    try {
      await setBaseCurrency(db, currency)
      await refreshRates(db)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const open = (key: string) => onOpen(key as Setting)

  return (
    <>
      <section className="block">
        <h2>Основное</h2>
        <ul className="full rows">
          <li>
            <label className="value-row">
              <span className="tile" aria-hidden="true"><CoinsIcon className="glyph" weight="fill" data-hue="green" /></span>
              <span className="what">Основная валюта</span>
              <select value={base} onChange={(e) => void changeBase(e.target.value)}>
                {[...new Set([base, ...COMMON_CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
          </li>
        </ul>
        {shown.length > 0 && (
          <p className="muted under">
            1 USD = {shown.map((c) => `${rates?.rates[c]?.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) ?? 'нет курса'} ${c}`).join(' · ')}
            {rates?.date && `, курс на ${formatDate(rates.date)}`}
          </p>
        )}
        {error && <p className="error under" role="alert">{error}</p>}
        <Menu onOpen={open} items={[
          { key: 'categories', name: SETTINGS.categories, icon: SquaresFourIcon, hue: 'orange', value: String(categories.length) },
        ]} />
      </section>
      <section className="block">
        <h2>Защита и данные</h2>
        <Menu onOpen={open} items={[
          { key: 'lock', name: SETTINGS.lock, icon: LockIcon, hue: 'indigo', value: readLock() ? 'Включён' : 'Выключен' },
          {
            key: 'sync', name: SETTINGS.sync, icon: CloudIcon, hue: 'blue', alert: trouble,
            value: info && (trouble ? 'Нужно внимание' : info.connected ? 'Включена' : 'Выключена'),
          },
          { key: 'backup', name: SETTINGS.backup, icon: DownloadSimpleIcon, hue: 'teal', value: info && (info.backup ? formatDate(info.backup) : 'Не было') },
          { key: 'saldo', name: SETTINGS.saldo, icon: FileCsvIcon, hue: 'purple' },
        ]} />
      </section>
      <p className="muted settings-version">Версия от {__BUILD__}</p>
    </>
  )
}
