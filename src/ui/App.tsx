import { ArrowLeftIcon, ArrowsLeftRightIcon, ChartPieSliceIcon, GearIcon, HouseIcon, WalletIcon, type Icon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { latestRates, refreshRates } from '../db/actions'
import { db } from '../db/db'
import { effectiveRates, type ManualRates } from '../domain/rates'
import { useFreshDay } from './useFreshDay'
import { useSync } from './useSync'
import { AccountDetail } from './accounts/AccountDetail'
import { AccountsScreen } from './accounts/AccountsScreen'
import { REPORTS, ReportsScreen, type Report } from './reports/Reports'
import { DashboardScreen } from './home/DashboardScreen'
import { OperationsScreen } from './operations/OperationsScreen'
import { SettingsScreen } from './settings/SettingsScreen'

const TABS = ['Главная', 'Операции', 'Счета', 'Отчёты', 'Настройки'] as const
type Tab = (typeof TABS)[number]

const ICONS: Record<Tab, Icon> = {
  Главная: HouseIcon, Операции: ArrowsLeftRightIcon, Счета: WalletIcon, Отчёты: ChartPieSliceIcon, Настройки: GearIcon,
}

/** Раздел хранится в адресе, чтобы обновление страницы оставляло на нём. */
const SLUGS: Record<Tab, string> = {
  Главная: 'home', Операции: 'operations', Счета: 'accounts', Отчёты: 'reports', Настройки: 'settings',
}
/** Адрес вида #reports/budget или #accounts/<id>: раздел и то, что в нём открыто. */
function fromHash(): { tab: Tab; report?: Report; accountId?: string } {
  const [slug, sub] = location.hash.slice(1).split('/')
  const tab = TABS.find((t) => SLUGS[t] === slug) ?? 'Главная'
  return {
    tab,
    report: tab === 'Отчёты' && sub in REPORTS ? (sub as Report) : undefined,
    accountId: tab === 'Счета' && sub ? sub : undefined,
  }
}

function TabIcon({ tab, active }: { tab: Tab; active: boolean }) {
  const Glyph = ICONS[tab]
  return <Glyph weight={active ? 'fill' : 'regular'} aria-hidden="true" />
}

export function App() {
  const [{ tab, report, accountId }, setRoute] = useState(fromHash)
  const setTab = (next: Tab) => {
    // Повторное нажатие на раздел поднимает наверх, как в обычных приложениях.
    scrollTo({ top: 0, behavior: next === tab && !report && !accountId ? 'smooth' : 'instant' })
    history.replaceState(null, '', `#${SLUGS[next]}`)
    setRoute({ tab: next })
  }
  // Отчёт и счёт открываются новой записью в истории: системная кнопка «Назад» возвращает, откуда пришли.
  const open = (next: Tab, sub: string) => {
    history.pushState({ inside: true }, '', `#${SLUGS[next]}/${sub}`)
    scrollTo(0, 0)
    setRoute(fromHash())
  }
  const openReport = (next: Report) => open('Отчёты', next)
  const back = () => (history.state?.inside ? history.back() : setTab(tab))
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
  const updateRates = useCallback(() => {
    if (currencyKey) refreshRates(db).catch(() => {})
  }, [currencyKey])
  const day = useFreshDay(updateRates)
  useEffect(updateRates, [updateRates, day])

  // Открытый счёт удалили (здесь или через синхронизацию) — возвращаемся к списку.
  const account = data?.accounts.find((a) => a.id === accountId)
  const gone = !!data && !!accountId && !account
  useEffect(() => {
    if (gone) back()
  }, [gone])

  const attention = useSync(data)

  const rates = useMemo(() => data && effectiveRates(data.latest, data.manual), [data])
  if (!data) return null
  const { accounts, operations, categories, plans, months, base, manual } = data
  const title = report ? REPORTS[report] : account?.name
  return (
    <>
      {title !== undefined ? (
        <header className="topbar on">
          <button type="button" aria-label="Назад" onClick={back}><ArrowLeftIcon className="glyph" weight="bold" /></button>
          <h1>{title}</h1>
        </header>
      ) : (
        // Названия у разделов не видно: раздел подсвечен в меню. Полоса прикрывает часы и батарею.
        <div className="topbar on bare" aria-hidden="true" />
      )}
      <main className={title !== undefined ? 'inner' : undefined}>
        {title === undefined && <h1 className="sr">{tab}</h1>}
        {attention && tab !== 'Настройки' && (
          <button className="sync-banner" onClick={() => setTab('Настройки')}>{attention}</button>
        )}
        <div className="screen" key={`${tab}/${report ?? account?.id}`}>
          {tab === 'Главная' && (
            <DashboardScreen accounts={accounts} operations={operations} categories={categories}
              plans={plans} months={months} base={base} rates={rates} manual={manual} onAddAccount={() => setTab('Счета')}
              onOpenBudgets={() => openReport('budget')} />
          )}
          {tab === 'Счета' && (account ? (
            <AccountDetail account={account} accounts={accounts} operations={operations} categories={categories}
              base={base} rates={rates} manual={manual} />
          ) : (
            <AccountsScreen accounts={accounts} operations={operations} base={base} rates={rates} manual={manual}
              onOpen={(id) => open('Счета', id)} />
          ))}
          {tab === 'Операции' && (
            <OperationsScreen operations={operations} accounts={accounts} categories={categories} onAddAccount={() => setTab('Счета')}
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
