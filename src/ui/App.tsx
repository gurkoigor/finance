import { ArrowLeftIcon, ArrowsLeftRightIcon, ChartPieSliceIcon, GearIcon, HouseIcon, WalletIcon, type Icon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { latestRates, refreshRates } from '../db/actions'
import { db } from '../db/db'
import { effectiveRates, type ManualRates } from '../domain/rates'
import { useSync } from './useSync'
import { AccountsScreen } from './AccountsScreen'
import { REPORTS, ReportsScreen, type Report } from './Reports'
import { DashboardScreen } from './DashboardScreen'
import { OperationsScreen } from './OperationsScreen'
import { SettingsScreen } from './SettingsScreen'

const TABS = ['Главная', 'Операции', 'Счета', 'Отчёты', 'Настройки'] as const
type Tab = (typeof TABS)[number]

const ICONS: Record<Tab, Icon> = {
  Главная: HouseIcon, Операции: ArrowsLeftRightIcon, Счета: WalletIcon, Отчёты: ChartPieSliceIcon, Настройки: GearIcon,
}

/** Раздел хранится в адресе, чтобы обновление страницы оставляло на нём. */
const SLUGS: Record<Tab, string> = {
  Главная: 'home', Операции: 'operations', Счета: 'accounts', Отчёты: 'reports', Настройки: 'settings',
}
/** Адрес вида #reports/budget: раздел и, для отчётов, сам отчёт. */
function fromHash(): { tab: Tab; report?: Report } {
  const [slug, sub] = location.hash.slice(1).split('/')
  const tab = TABS.find((t) => SLUGS[t] === slug) ?? 'Главная'
  return { tab, report: tab === 'Отчёты' && sub in REPORTS ? (sub as Report) : undefined }
}

function TabIcon({ tab, active }: { tab: Tab; active: boolean }) {
  const Glyph = ICONS[tab]
  return <Glyph weight={active ? 'fill' : 'regular'} aria-hidden="true" />
}

export function App() {
  const [{ tab, report }, setRoute] = useState(fromHash)
  const setTab = (next: Tab) => {
    // Повторное нажатие на раздел поднимает наверх, как в обычных приложениях.
    scrollTo({ top: 0, behavior: next === tab && !report ? 'smooth' : 'instant' })
    history.replaceState(null, '', `#${SLUGS[next]}`)
    setRoute({ tab: next })
  }
  // Отчёт открывается новой записью в истории: системная кнопка «Назад» возвращает, откуда пришли.
  const openReport = (next: Report) => {
    history.pushState({ inside: true }, '', `#${SLUGS['Отчёты']}/${next}`)
    scrollTo(0, 0)
    setRoute({ tab: 'Отчёты', report: next })
  }
  const back = () => (history.state?.inside ? history.back() : setTab('Отчёты'))
  useEffect(() => {
    const sync = () => setRoute(fromHash())
    addEventListener('hashchange', sync)
    addEventListener('popstate', sync)
    return () => {
      removeEventListener('hashchange', sync)
      removeEventListener('popstate', sync)
    }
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
      {report ? (
        <header className="topbar on">
          <button type="button" aria-label="Назад" onClick={back}><ArrowLeftIcon className="glyph" weight="bold" /></button>
          <h1>{REPORTS[report]}</h1>
        </header>
      ) : (
        // Названия у разделов не видно: раздел подсвечен в меню. Полоса прикрывает часы и батарею.
        <div className="topbar on bare" aria-hidden="true" />
      )}
      <main className={report ? 'inner' : undefined}>
        {!report && <h1 className="sr">{tab}</h1>}
        {attention && tab !== 'Настройки' && (
          <button className="sync-banner" onClick={() => setTab('Настройки')}>{attention}</button>
        )}
        <div className="screen" key={`${tab}/${report}`}>
          {tab === 'Главная' && (
            <DashboardScreen accounts={accounts} operations={operations} categories={categories}
              plans={plans} months={months} base={base} rates={rates} manual={manual} onAddAccount={() => setTab('Счета')}
              onOpenBudgets={() => openReport('budget')} onOpenGoals={() => openReport('goals')} />
          )}
          {tab === 'Счета' && <AccountsScreen accounts={accounts} operations={operations} base={base} rates={rates} manual={manual} />}
          {tab === 'Операции' && (
            <OperationsScreen operations={operations} accounts={accounts} categories={categories}
              base={base} rates={rates} />
          )}
          {tab === 'Отчёты' && (
            <ReportsScreen report={report} onOpen={openReport} plans={plans} months={months} operations={operations}
              categories={categories} accounts={accounts} base={base} rates={rates} manual={manual} />
          )}
          {tab === 'Настройки' && (
            <SettingsScreen categories={categories} base={base} currencies={accounts.flatMap((a) => a.currencies)} rates={rates} manual={manual} />
          )}
        </div>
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
