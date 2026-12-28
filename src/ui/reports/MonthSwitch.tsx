import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { addMonths, formatMonth } from '../shared/dates'

export function MonthSwitch({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  return (
    <div className="month-switch">
      <button aria-label="Предыдущий месяц" onClick={() => onChange(addMonths(month, -1))}>
        <CaretLeftIcon className="glyph" weight="bold" />
      </button>
      <strong>{formatMonth(month)}</strong>
      <button aria-label="Следующий месяц" onClick={() => onChange(addMonths(month, 1))}>
        <CaretRightIcon className="glyph" weight="bold" />
      </button>
    </div>
  )
}
