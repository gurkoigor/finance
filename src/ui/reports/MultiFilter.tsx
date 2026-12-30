import { ArrowLeftIcon, CaretDownIcon } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { ACCOUNT_GROUPS, groupOf } from '../../domain/accountGroups'
import type { Account, Category } from '../../domain/types'
import { GroupIcon, GROUPS } from '../accounts/groups'
import { CategoryIcon, iconOf, REST } from '../shared/CategoryIcon'
import { useBackClose } from '../shared/useBackClose'

export interface FilterGroup {
  title: string
  note?: string
  items: { id: string; name: string; icon: ReactNode }[]
}

/** linked — в этом отчёте имущество считается вместе со всем, что к нему относится. */
export const accountFilter = (accounts: Account[], linked = false): FilterGroup[] =>
  ACCOUNT_GROUPS.map((group) => ({
    title: GROUPS[group].title,
    note: linked && group === 'property' ? 'Всё, что к нему относится, с любого счёта' : undefined,
    items: accounts.filter((a) => groupOf(a) === group).map((a) => ({ id: a.id, name: a.name, icon: <GroupIcon group={group} /> })),
  })).filter((g) => g.items.length)

export const categoryFilter = (categories: Category[], kind: Category['kind']): FilterGroup => ({
  title: kind === 'expense' ? 'Расходы' : 'Доходы',
  items: categories.filter((c) => c.kind === kind).map((c) => ({ id: c.id, name: c.name, icon: <CategoryIcon name={iconOf(c)} /> })),
})

export const restFilter = { id: '', name: REST, icon: <CategoryIcon name="none" /> }

interface Props {
  /** «Счета», «Категории». */
  title: string
  /** Подпись кнопки, пока ничего не выбрано: «Все счета». */
  all: string
  groups: FilterGroup[]
  value: string[] | null
  onChange: (value: string[] | null) => void
}

/** Кнопка фильтра; по нажатию — список с галочками. */
export function MultiFilter({ title, all, groups, value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const items = groups.flatMap((g) => g.items)
  const every = items.map((i) => i.id)
  const label = !value ? all
    : value.length === 1 ? items.find((i) => i.id === value[0])?.name ?? `${title}: 1` : `${title}: ${value.length}`
  return (
    <>
      <button type="button" className={value ? 'filter on' : 'filter'} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span>{label}</span>
        <CaretDownIcon className="glyph" weight="bold" aria-hidden="true" />
      </button>
      {open && (
        <FilterSheet title={title} groups={groups} checked={value ?? every} onClose={() => setOpen(false)}
          onApply={(ids) => {
            onChange(ids.length === every.length ? null : ids)
            setOpen(false)
          }} />
      )}
    </>
  )
}

function FilterSheet({ title, groups, checked, onApply, onClose }: {
  title: string
  groups: FilterGroup[]
  checked: string[]
  onApply: (ids: string[]) => void
  onClose: () => void
}) {
  useBackClose(onClose)
  const [ids, setIds] = useState(() => new Set(checked))
  const toggle = (own: string[], on: boolean) => {
    const next = new Set(ids)
    for (const id of own) if (on) next.add(id); else next.delete(id)
    setIds(next)
  }
  const every = groups.flatMap((g) => g.items.map((i) => i.id))
  const chosen = every.filter((id) => ids.has(id))

  return (
    <div className="picker filter-sheet" role="dialog" aria-label={title}>
      <header>
        <button type="button" aria-label="Назад" onClick={onClose}><ArrowLeftIcon className="glyph" weight="bold" /></button>
        <strong>{title}</strong>
      </header>
      <div className="filter-all">
        <button type="button" className="quiet" onClick={() => toggle(every, true)}>Выбрать все</button>
        <button type="button" className="quiet" onClick={() => toggle(every, false)}>Снять все</button>
      </div>
      <div className="picker-body">
        {groups.map((g) => {
          const own = g.items.map((i) => i.id)
          const on = own.filter((id) => ids.has(id)).length
          return (
            <section key={g.title}>
              {groups.length > 1 && (
                <label className="filter-group">
                  <strong>{g.title}{g.note && <small className="muted">{g.note}</small>}</strong>
                  <input type="checkbox" checked={on === own.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < own.length }}
                    onChange={(e) => toggle(own, e.target.checked)} />
                </label>
              )}
              <div className="full">
                {g.items.map((i) => (
                  <label key={i.id}>
                    <span className="tile" aria-hidden="true">{i.icon}</span>
                    <span>{i.name}</span>
                    <input type="checkbox" checked={ids.has(i.id)} onChange={(e) => toggle([i.id], e.target.checked)} />
                  </label>
                ))}
              </div>
            </section>
          )
        })}
      </div>
      <footer>
        <button type="button" className="primary" disabled={!chosen.length} onClick={() => onApply(chosen)}>
          {chosen.length ? 'Показать' : 'Отметьте хотя бы одно'}
        </button>
      </footer>
    </div>
  )
}
