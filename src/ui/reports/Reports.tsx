import {
  BatteryMediumIcon, ChartBarIcon, ChartLineUpIcon, ChartPieSliceIcon, type Icon,
} from '@phosphor-icons/react'
import type { ComponentProps } from 'react'
import { categoryRows, monthForecast, plannedSum } from '../../domain/budget'
import { accountBalances, totalBalance } from '../../domain/ledger'
import { thisMonth } from '../shared/dates'
import { Menu, type MenuItem } from '../shared/Menu'
import { wholeMoney } from '../shared/shortMoney'
import { Breakdown } from './Breakdown'
import { BudgetsScreen } from './BudgetsScreen'
import { Trends } from './Trends'

export const REPORTS = {
  breakdown: 'Разбивка', dynamics: 'Динамика', budget: 'Бюджет', capital: 'Капитал',
} as const
export type Report = keyof typeof REPORTS

const ITEMS: Record<Report, { icon: Icon; hue: string }> = {
  breakdown: { icon: ChartPieSliceIcon, hue: 'orange' }, dynamics: { icon: ChartBarIcon, hue: 'blue' },
  budget: { icon: BatteryMediumIcon, hue: 'green' }, capital: { icon: ChartLineUpIcon, hue: 'purple' },
}
const GROUPS: [string, Report[]][] = [
  ['Доходы и расходы', ['breakdown', 'dynamics', 'budget']],
  ['Накопления', ['capital']],
]

type Props = ComponentProps<typeof BudgetsScreen> & ComponentProps<typeof Breakdown> & Omit<ComponentProps<typeof Trends>, 'view'> & {
  report?: Report
  onOpen: (report: Report) => void
}

/** Главная цифра каждого отчёта за текущий месяц. */
function figures({ operations, categories, plans, months, accounts, base, rates }: Omit<Props, 'onOpen'>): Record<Report, Partial<MenuItem>> {
  const month = thisMonth()
  const { limit, actualExpense: spent, actualIncome: income } = monthForecast({
    month, currentMonth: month, plan: months.find((m) => m.month === month), operations,
    incomePlanned: plannedSum(month, categories, plans, 'income'), rows: categoryRows(month, operations, categories, plans),
  })
  const capital = totalBalance(accountBalances(accounts, operations), base, rates)
  const money = (amount: number) => wholeMoney(amount, base)
  const over = spent > limit
  return {
    breakdown: { note: 'Потрачено за месяц', value: money(spent) },
    dynamics: { note: 'Доходы минус расходы', value: `${income > spent ? '+' : ''}${money(income - spent)}` },
    budget: limit ? { note: over ? 'Сверх плана' : 'Осталось на месяц', value: money(Math.abs(limit - spent)), alert: over } : { note: 'План не задан' },
    capital: { note: 'На всех счетах сейчас', value: capital.missing.length ? undefined : money(capital.total) },
  }
}

/** Все отчёты в одном месте: сначала список, по нажатию — сам отчёт. */
export function ReportsScreen({ report, onOpen, ...data }: Props) {
  if (report === 'breakdown') return <Breakdown {...data} />
  if (report === 'dynamics') return <Trends view="flow" {...data} />
  if (report === 'capital') return <Trends view="balance" {...data} />
  if (report === 'budget') return <BudgetsScreen {...data} />

  const now = figures(data)
  return (
    <>
      {GROUPS.map(([title, items]) => (
        <section className="block" key={title}>
          <h2>{title}</h2>
          <Menu items={items.map((key) => ({ key, name: REPORTS[key], ...ITEMS[key], ...now[key] }))} onOpen={(key) => onOpen(key as Report)} />
        </section>
      ))}
    </>
  )
}
