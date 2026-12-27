import { InfinityIcon } from '@phosphor-icons/react'
import { activeRows, type CategoryRow } from '../domain/budget'
import type { Category } from '../domain/types'
import { CategoryIcon, iconOf } from './CategoryIcon'
import { PlanBar } from './PlanBar'

interface Props {
  rows: CategoryRow[]
  rest: { planned: number; spent: number }
  categories: Category[]
  base: string
  month: string
}

/** Категории с планом и одной строкой всё остальное: так в бюджет попадает каждый расход. */
export function ExpenseBars({ rows, rest, categories, base, month }: Props) {
  const find = (id: string) => categories.find((c) => c.id === id)

  return (
    <>
      {activeRows(rows).filter((r) => r.planned).map((r) => (
        <PlanBar key={r.categoryId} name={find(r.categoryId)?.name ?? 'Без категории'} month={month} base={base}
          icon={<CategoryIcon name={iconOf(find(r.categoryId))} />} actual={r.spent} planned={r.planned} />
      ))}
      {(rest.planned > 0 || rest.spent > 0) && (
        <PlanBar name="Остальное вне бюджета" icon={<InfinityIcon className="glyph" weight="bold" />}
          actual={rest.spent} planned={rest.planned} base={base} month={month} />
      )}
    </>
  )
}
