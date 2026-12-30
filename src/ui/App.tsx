import { ArrowLeftIcon, ArrowsLeftRightIcon, ChartPieSliceIcon, GearIcon, HouseIcon, WalletIcon, type Icon } from '@phosphor-icons/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { latestRates, refreshRates } from '../db/actions'
import { db } from '../db/db'
import { lastUsedAccount, splitPlanned, type CategorySlice } from '../domain/history'
import { linkFees } from '../domain/ledger'
import { AddButton } from './shared/AddButton'
import { useFreshDay } from './useFreshDay'
import { useSync } from './useSync'
import { isGuest } from '../sync/sync'
import { Viewer } from './shared/viewer'
import { AccountDetail } from './accounts/AccountDetail'
import { AccountsScreen } from './accounts/AccountsScreen'
import { REPORTS, ReportsScreen, type Report } from './reports/Reports'
import { DashboardScreen } from './home/DashboardScreen'
import { OperationForm } from './operations/OperationForm'
import { CategoryOperations } from './operations/CategoryOperations'
import { OperationsScreen } from './operations/OperationsScreen'
import { SETTINGS, SettingsScreen, type Setting } from './settings/SettingsScreen'
import { REST } from './shared/CategoryIcon'
import { useSumsHidden } from './shared/hiddenSums'

const TABS = ['Главная', 'Операции', 'Счета', 'Отчёты', 'Настройки'] as const
type Tab = (typeof TABS)[number]

const ICONS: Record<Tab, Icon> = {
  Главная: HouseIcon, Операции: ArrowsLeftRightIcon, Счета: WalletIcon, Отчёты: ChartPieSliceIcon, Настройки: GearIcon,
}

/** Раздел хранится в адресе, чтобы обновление страницы оставляло на нём. */
const SLUGS: Record<Tab, string> = {
  Главная: 'home', Операции: 'operations', Счета: 'accounts', Отчёты: 'reports', Настройки: 'settings',
}
const sliceToHash = ({ kind, period, categoryId, also = [], accounts }: CategorySlice) =>
  [kind, period || 'all', [categoryId || 'none', ...also].join(','), ...(accounts ? [accounts.join(',')] : [])].join('/')

/** Адрес вида #reports/budget, #settings/sync, #accounts/<id> или #operations/expense/2026-12/<категория>/<счета>: раздел и что в нём открыто. */
function fromHash(): { tab: Tab; report?: Report; setting?: Setting; accountId?: string; slice?: CategorySlice } {
  const [slug, sub, period, picked, only] = location.hash.slice(1).split('/')
  const [categoryId, ...also] = (picked ?? '').split(',')
  const tab = TABS.find((t) => SLUGS[t] === slug) ?? 'Главная'
  return {
    tab,
    report: tab === 'Отчёты' && sub in REPORTS ? (sub as Report) : undefined,
    setting: tab === 'Настройки' && sub in SETTINGS ? (sub as Setting) : undefined,
    accountId: tab === 'Счета' && sub ? sub : undefined,
    slice: tab === 'Операции' && categoryId && (sub === 'expense' || sub === 'income')
      ? { kind: sub, period: period === 'all' ? '' : period, categoryId: categoryId === 'none' ? '' : categoryId, also, accounts: only ? only.split(',') : null }
      : undefined,
  }
}

function TabIcon({ tab, active }: { tab: Tab; active: boolean }) {
  const Glyph = ICONS[tab]
  return <Glyph weight={active ? 'fill' : 'regular'} aria-hidden="true" />
}

export function App() {
  const [{ tab, report, setting, accountId, slice }, setRoute] = useState(fromHash)
  const setTab = (next: Tab) => {
    // Повторное нажатие на раздел поднимает наверх, как в обычных приложениях.
    scrollTo({ top: 0, behavior: next === tab && !report && !setting && !accountId && !slice ? 'smooth' : 'instant' })
    history.replaceState(null, '', `#${SLUGS[next]}`)
    setRoute({ tab: next })
  }
  // Отчёт и счёт открываются новой записью в истории: системная кнопка «Назад» возвращает, откуда пришли.
  const open = (next: Tab, sub = '') => {
    history.pushState({ inside: true }, '', `#${SLUGS[next]}${sub && `/${sub}`}`)
    scrollTo(0, 0)
    setRoute(fromHash())
  }
  const openCategory = (next: CategorySlice) => open('Операции', sliceToHash(next))
  const openReport = (next: Report) => open('Отчёты', next)
  const openSetting = (next: Setting) => open('Настройки', next)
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
  const viewer = useLiveQuery(() => isGuest(db))
  const sumsHidden = useSumsHidden()
  const [adding, setAdding] = useState(false)

  const split = useMemo(() => data && splitPlanned(linkFees(data.operations, data.accounts), day), [data, day])
  const lastAccountId = useMemo(() => data && lastUsedAccount(data.operations, data.accounts), [data])
  if (!data || !split || viewer === undefined) return null
  const { operations, planned } = split
  const { accounts, categories, plans, months, base, latest: rates } = data
  const title = report ? REPORTS[report]
    : setting ? SETTINGS[setting]
    : slice ? categories.find((c) => c.id === slice.categoryId)?.name ?? REST
    : account?.name
  // «+» только там, где операции записывают; в остальных разделах меню во всю ширину.
  const canAdd = !viewer && (tab === 'Главная' || tab === 'Операции')
  // Без счёта операцию записать некуда: сначала ведём к счетам.
  const add = () => (accounts.some((a) => !a.archived) ? setAdding(true) : setTab('Счета'))
  return (
    <Viewer value={viewer}>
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
          <button className="sync-banner" onClick={() => openSetting('sync')}>{attention}</button>
        )}
        {/* Скрытие сумм в ключе: списки, которые помнят прошлый вид, рисуются заново. */}
        <div className="screen" key={`${sumsHidden}/${tab}/${report ?? setting ?? account?.id ?? (slice && sliceToHash(slice))}`}>
          {tab === 'Главная' && (
            <DashboardScreen accounts={accounts} operations={operations} categories={categories}
              plans={plans} months={months} base={base} rates={rates} onAddAccount={() => setTab('Счета')}
              onOpenAccounts={() => open('Счета')} onOpenBudgets={() => openReport('budget')} onOpenCategory={openCategory} />
          )}
          {tab === 'Счета' && (account ? (
            <AccountDetail account={account} accounts={accounts} operations={operations} planned={planned} categories={categories}
              base={base} rates={rates} />
          ) : (
            <AccountsScreen accounts={accounts} operations={operations} base={base} rates={rates}
              onOpen={(id) => open('Счета', id)} />
          ))}
          {tab === 'Операции' && (slice ? (
            <CategoryOperations slice={slice} operations={operations} planned={planned} accounts={accounts} categories={categories} base={base} rates={rates} />
          ) : (
            <OperationsScreen operations={operations} planned={planned} accounts={accounts} categories={categories} onAddAccount={() => setTab('Счета')}
              base={base} rates={rates} onAdd={add} />
          ))}
          {tab === 'Отчёты' && (
            <ReportsScreen report={report} onOpen={openReport} onOpenCategory={openCategory} plans={plans} months={months} operations={operations}
              categories={categories} accounts={accounts} base={base} rates={rates} />
          )}
          {tab === 'Настройки' && (
            <SettingsScreen setting={setting} onOpen={openSetting} categories={categories} base={base} currencies={accounts.flatMap((a) => a.currencies)} rates={rates} />
          )}
        </div>
        {adding && (
          <OperationForm accounts={accounts} operations={operations} categories={categories} base={base} rates={rates}
            lastAccountId={lastAccountId} onDone={() => setAdding(false)} />
        )}
      </main>
      <div className={canAdd ? 'dock' : 'dock wide'}>
        <nav>
          {TABS.map((t) => (
            <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>
              <TabIcon tab={t} active={t === tab} />
              {t}
            </button>
          ))}
        </nav>
        {canAdd && <AddButton onClick={add} />}
      </div>
    </Viewer>
  )
}
