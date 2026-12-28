import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { addMonths, formatMonth } from '../shared/dates'

/** Листает месяцы; step и label — для кварталов и лет. */
export function MonthSwitch({ month, onChange, step = 1, label = formatMonth(month) }: {
  month: string
  onChange: (month: string) => void
  step?: number
  label?: string
}) {
  return (
    <div className="month-switch">
      <button aria-label="Предыдущий период" onClick={() => onChange(addMonths(month, -step))}>
        <CaretLeftIcon className="glyph" weight="bold" />
      </button>
      <strong>{label}</strong>
      <button aria-label="Следующий период" onClick={() => onChange(addMonths(month, step))}>
        <CaretRightIcon className="glyph" weight="bold" />
      </button>
    </div>
  )
}
