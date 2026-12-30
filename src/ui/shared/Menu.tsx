import { CaretRightIcon, type Icon } from '@phosphor-icons/react'

export interface MenuItem {
  key: string
  name: string
  icon: Icon
  /** Цвет плитки, см. lists.css. */
  hue: string
  /** Что сейчас выбрано или включено: видно без захода внутрь. */
  value?: string
  alert?: boolean
  /** Пояснение под названием; тогда value — цифра, а не настройка. */
  note?: string
}

/** Меню раздела: строка со значком открывает страницу. */
export function Menu({ items, onOpen }: { items: MenuItem[]; onOpen: (key: string) => void }) {
  return (
    <ul className="full rows">
      {items.map(({ key, name, icon: Glyph, hue, value, alert, note }) => (
        <li key={key}>
          <button type="button" className="account operation" onClick={() => onOpen(key)}>
            <span className="tile" aria-hidden="true"><Glyph className="glyph" weight="fill" data-hue={hue} /></span>
            <span className="what">{name}{note && <small>{note}</small>}</span>
            {value && <span className={`value${note ? ' figure' : ''}${alert ? ' error' : ''}`}>{value}</span>}
            <CaretRightIcon className="glyph caret" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}
