import { ArrowLeftIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { deleteCategory, newId, saveCategory } from '../../db/actions'
import { db } from '../../db/db'
import type { Category } from '../../domain/types'
import { CategoryIcon, ICONS, iconOf } from './CategoryIcon'
import { useBackClose } from './useBackClose'

interface Props {
  /** Без категории — создание новой. */
  category?: Category
  kind: Category['kind']
  categories: Category[]
  initialName?: string
  onDone: (categoryId?: string) => void
}

/** Создание и правка категории. Может жить внутри формы, поэтому все кнопки — type="button". */
export function CategoryEditor({ category, kind, categories, initialName, onDone }: Props) {
  useBackClose(() => onDone())
  const [name, setName] = useState(category?.name ?? initialName ?? '')
  const [icon, setIcon] = useState(category ? iconOf(category) : 'box')
  const [error, setError] = useState('')

  const run = async (action: () => Promise<string | undefined>) => {
    try {
      onDone(await action())
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const save = () => run(async () => {
    const id = category?.id ?? newId()
    const order = category?.order ?? Math.max(-1, ...categories.map((c) => c.order)) + 1
    await saveCategory(db, { ...category, id, name, kind, order, icon })
    return id
  })

  return (
    <div className="picker" role="dialog" aria-label="Категория"
      onKeyDown={(e) => e.key === 'Enter' && e.target instanceof HTMLInputElement && e.preventDefault()}>
      <header>
        <button type="button" aria-label="Назад" onClick={() => onDone()}><ArrowLeftIcon className="glyph" weight="bold" /></button>
        <strong>{category ? 'Категория' : 'Новая категория'}</strong>
      </header>
      <div className="picker-body">
        <div className="extra">
          <input aria-label="Название категории" placeholder="Название" autoFocus={!category} value={name}
            onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid">
          {Object.keys(ICONS).filter((k) => k !== 'none').map((k) => (
            <button type="button" key={k} aria-label={`Значок ${k}`} aria-pressed={k === icon} onClick={() => setIcon(k)}>
              <span className="circle"><CategoryIcon name={k} /></span>
            </button>
          ))}
        </div>
        <div className="extra">
          {error && <p className="error" role="alert">{error}</p>}
          <button type="button" className="primary" onClick={() => void save()}>
            {category ? 'Сохранить' : 'Создать категорию'}
          </button>
          {category && (
            <button type="button" className="danger" onClick={() =>
              confirm(`Удалить категорию «${category.name}»? Операции останутся без категории, её план в бюджете удалится.`)
              && void run(async () => { await deleteCategory(db, category.id); return undefined })}>
              Удалить категорию
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
