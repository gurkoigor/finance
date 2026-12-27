import { ArrowsLeftRightIcon, ChartPieSliceIcon, GearIcon, HouseIcon, WalletIcon, type Icon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { latestRates, refreshRates } from '../db/actions'
import { db } from '../db/db'
import { effectiveRates, type ManualRates } from '../domain/rates'
import { useSync } from './useSync'
import { AccountsScreen } from './AccountsScreen'
import { PlanScreen } from './PlanScreen'
import { DashboardScreen } from './DashboardScreen'
import { OperationsScreen } from './OperationsScreen'
import { SettingsScreen } from './SettingsScreen'

const TABS = ['Главная', 'Операции', 'Бюджет', 'Счета', 'Настройки'] as const
type Tab = (typeof TABS)[number]

const ICONS: Record<Tab, Icon> = {
  Главная: HouseIcon, Операции: ArrowsLeftRightIcon, Бюджет: ChartPieSliceIcon, Счета: WalletIcon, Настройки: GearIcon,
}

/** Раздел хранится в адресе, чтобы обновление страницы оставляло на нём. */
const SLUGS: Record<Tab, string> = {
  Главная: 'home', Операции: 'operations', Бюджет: 'budgets', Счета: 'accounts', Настройки: 'settings',
}
const tabFromHash = (): Tab => TABS.find((t) => `#${SLUGS[t]}` === location.hash) ?? 'Главная'

function TabIcon({ tab, active }: { tab: Tab; active: boolean }) {
  const Glyph = ICONS[tab]
  return <Glyph weight={active ? 'fill' : 'regular'} aria-hidden="true" />
}

export function App() {
  const [tab, setCurrentTab] = useState<Tab>(tabFromHash)
  const setTab = (next: Tab) => {
    history.replaceState(null, '', `#${SLUGS[next]}`)
    setCurrentTab(next)
  }
  useEffect(() => {
    const sync = () => setCurrentTab(tabFromHash())
    addEventListener('hashchange', sync)
    return () => removeEventListener('hashchange', sync)
  }, [])
  const data = useLiveQuery(async () => ({
    accounts: await db.accounts.orderBy('order').toArray(),
    operations: await db.operations.toArray(),
    categories: await db.categories.orderBy('order').toArray(),
    plans: await db.categoryPlans.toArray(),
    months: await db.months.toArray(),
    base: (await db.settings.get('baseCurrency'))?.value ?? 'USD',
    manual: JSON.parse((await db.settings.get('manualRates'))?.value ?? '{}') as ManualRates,
    latest: await latestRates(db),
  }))

  // Без сети остаются последние сохранённые курсы.
  const currencyKey = data && [data.base, ...data.accounts.flatMap((a) => a.currencies)].join()
  useEffect(() => {
    if (currencyKey) refreshRates(db).catch(() => {})
  }, [currencyKey])

  const attention = useSync(data)

  if (!data) return null
  const { accounts, operations, categories, plans, months, base, manual, latest } = data
  const rates = effectiveRates(latest, manual)
  return (
    <>
      <main>
        <h1>{tab}</h1>
        {attention && tab !== 'Настройки' && (
          <button className="sync-banner" onClick={() => setTab('Настройки')}>{attention}</button>
        )}
        {tab === 'Главная' && (
          <DashboardScreen accounts={accounts} operations={operations} categories={categories}
            plans={plans} months={months} base={base} rates={rates} manual={manual} onAddAccount={() => setTab('Счета')}
            onOpenBudgets={() => { sessionStorage.setItem('plan-view', 'budget'); setTab('Бюджет') }}
            onOpenGoals={() => { sessionStorage.setItem('plan-view', 'goals'); setTab('Бюджет') }} />
        )}
        {tab === 'Счета' && <AccountsScreen accounts={accounts} operations={operations} base={base} rates={rates} manual={manual} />}
        {tab === 'Операции' && (
          <OperationsScreen operations={operations} accounts={accounts} categories={categories}
            base={base} rates={rates} />
        )}
        {tab === 'Бюджет' && (
          <PlanScreen plans={plans} months={months} operations={operations} categories={categories} base={base}
            accounts={accounts} rates={rates} />
        )}
        {tab === 'Настройки' && (
          <SettingsScreen categories={categories} base={base} currencies={accounts.flatMap((a) => a.currencies)} rates={rates} manual={manual} />
        )}
      </main>
      <nav>
        {TABS.map((t) => (
          <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>
            <TabIcon tab={t} active={t === tab} />
            {t}
          </button>
        ))}
      </nav>
    </>
  )
}
