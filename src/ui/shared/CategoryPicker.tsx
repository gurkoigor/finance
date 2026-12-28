import { ArrowLeftIcon, PlusIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Category } from '../../domain/types'
import { CategoryEditor } from './CategoryEditor'
import { CategoryIcon, iconOf } from './CategoryIcon'
import { useBackClose } from './useBackClose'

interface Props {
  categories: Category[]
  kind: Category['kind']
  value: string
  onPick: (categoryId: string) => void
  onClose: () => void
  /** Плитка «Без категории»; в бюджете она не нужна. */
  withNone?: boolean
  title?: string
}

/** Полный экран выбора категории. Живёт внутри формы операции, поэтому все кнопки — type="button". */
export function CategoryPicker({ categories, kind, value, onPick, onClose, withNone = true, title = 'Выберите категорию' }: Props) {
  useBackClose(onClose)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const needle = query.trim().toLowerCase()
  const own = categories.filter((c) => c.kind === kind)
  const shown = own.filter((c) => c.name.toLowerCase().includes(needle))

  const tile = (id: string, label: string, glyph: string) => (
    <button type="button" key={id} aria-pressed={id === value} onClick={() => onPick(id)}>
      <span className="circle"><CategoryIcon name={glyph} /></span>
      <span className="caption">{label}</span>
    </button>
  )

  if (creating) {
    return (
      <CategoryEditor kind={kind} categories={categories} initialName={query.trim()}
        onDone={(id) => (id ? onPick(id) : setCreating(false))} />
    )
  }

  return (
    // Enter в поле поиска не должен сохранять операцию.
    <div className="picker" role="dialog" aria-label="Выбор категории"
      onKeyDown={(e) => e.key === 'Enter' && e.target instanceof HTMLInputElement && e.preventDefault()}>
      <header>
        <button type="button" aria-label="Назад" onClick={onClose}><ArrowLeftIcon className="glyph" weight="bold" /></button>
        <strong>{title}</strong>
      </header>
      <div className="picker-body">
        <div className="extra">
          <input type="search" aria-label="Поиск категории" placeholder="Поиск" value={query}
            onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="grid">
          {withNone && !needle && tile('', 'Без категории', 'none')}
          {shown.map((c) => tile(c.id, c.name, iconOf(c)))}
          <button type="button" onClick={() => setCreating(true)}>
            <span className="circle add"><PlusIcon className="glyph" weight="bold" /></span>
            <span className="caption">Новая</span>
          </button>
        </div>
      </div>
    </div>
  )
}
