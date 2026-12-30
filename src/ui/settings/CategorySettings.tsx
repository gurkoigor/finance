import { PlusButton } from '../shared/PlusButton'
import { CaretRightIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Category } from '../../domain/types'
import { CategoryEditor } from '../shared/CategoryEditor'
import { CategoryIcon, iconOf } from '../shared/CategoryIcon'

const GROUPS = [['expense', 'Расходы'], ['income', 'Доходы']] as const

export function CategorySettings({ categories }: { categories: Category[] }) {
  const [editing, setEditing] = useState<{ category?: Category; kind: Category['kind'] } | null>(null)

  return (
    <>
      {GROUPS.map(([kind, title]) => (
        <section className="block" key={kind}>
          <div className="head">
            <h2>{title}</h2>
            <PlusButton label={kind === 'income' ? 'Добавить категорию доходов' : 'Добавить категорию расходов'} onClick={() => setEditing({ kind })} />
          </div>
          <ul className="full rows">
            {categories.filter((c) => c.kind === kind).map((c) => (
              <li key={c.id}>
                <button type="button" className="account operation" onClick={() => setEditing({ category: c, kind })}>
                  <span className="tile" aria-hidden="true"><CategoryIcon name={iconOf(c)} /></span>
                  <span className="what">
                    {c.name}
                  </span>
                  <CaretRightIcon className="glyph caret" aria-hidden="true" />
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
