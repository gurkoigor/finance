import {
  BatteryMediumIcon, CaretRightIcon, ChartBarIcon, ChartLineUpIcon, ChartPieSliceIcon, type Icon,
} from '@phosphor-icons/react'
import type { ComponentProps } from 'react'
import type { ManualRates } from '../../domain/rates'
import { Breakdown } from './Breakdown'
import { BudgetsScreen } from './BudgetsScreen'
import { Trends } from './Trends'

export const REPORTS = {
  breakdown: 'Разбивка', dynamics: 'Динамика', budget: 'Бюджет', capital: 'Капитал',
} as const
export type Report = keyof typeof REPORTS

const ICONS: Record<Report, Icon> = {
  breakdown: ChartPieSliceIcon, dynamics: ChartBarIcon, budget: BatteryMediumIcon, capital: ChartLineUpIcon,
}
const GROUPS: [string, Report[]][] = [
  ['Доходы и расходы', ['breakdown', 'dynamics', 'budget']],
  ['Накопления', ['capital']],
]

type Props = ComponentProps<typeof BudgetsScreen> & ComponentProps<typeof Breakdown> & Omit<ComponentProps<typeof Trends>, 'view'> & {
  report?: Report
  manual: ManualRates
  onOpen: (report: Report) => void
}

/** Все отчёты в одном месте: сначала список, по нажатию — сам отчёт. */
export function ReportsScreen({ report, onOpen, ...data }: Props) {
  if (report === 'breakdown') return <Breakdown {...data} />
  if (report === 'dynamics') return <Trends view="flow" {...data} />
  if (report === 'capital') return <Trends view="balance" {...data} />
  if (report === 'budget') return <BudgetsScreen {...data} />

  return (
    <>
      {GROUPS.map(([title, items]) => (
        <section className="card menu" key={title}>
          <h2>{title}</h2>
          <ul>
            {items.map((key) => {
              const Glyph = ICONS[key]
              return (
                <li key={key}>
                  <button type="button" onClick={() => onOpen(key)}>
                    <Glyph className="glyph lead" weight="fill" aria-hidden="true" />
                    <span>{REPORTS[key]}</span>
                    <CaretRightIcon className="glyph caret" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}
