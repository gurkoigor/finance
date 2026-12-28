import { CaretRightIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Category } from '../../domain/types'
import { CategoryEditor } from '../shared/CategoryEditor'
import { CategoryIcon, iconOf } from '../shared/CategoryIcon'

const GROUPS = [['expense', 'Категории расходов'], ['income', 'Категории доходов']] as const

export function CategorySettings({ categories }: { categories: Category[] }) {
  const [editing, setEditing] = useState<{ category?: Category; kind: Category['kind'] } | null>(null)

  return (
    <>
      {GROUPS.map(([kind, title]) => (
        <section key={kind}>
          <div className="head section-head">
            <h2>{title}</h2>
            <button type="button" className="quiet" onClick={() => setEditing({ kind })}>Добавить</button>
          </div>
          <ul className="card">
            {categories.filter((c) => c.kind === kind).map((c) => (
              <li key={c.id}>
                <button type="button" className="account operation" onClick={() => setEditing({ category: c, kind })}>
                  <span className="tile"><CategoryIcon name={iconOf(c)} /></span>
                  <span className="what">
                    {c.name}
                  </span>
                  <CaretRightIcon className="glyph" weight="bold" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {editing && (
        <CategoryEditor category={editing.category} kind={editing.kind} categories={categories}
          onDone={() => setEditing(null)} />
      )}
    </>
  )
}
