import { PlusIcon } from '@phosphor-icons/react'
import { useViewer } from './viewer'

/** Маленький «+» справа от заголовка списка. label читают программы экранного доступа: видимого слова у кнопки нет. */
export function PlusButton({ label, onClick }: { label: string; onClick: () => void }) {
  if (useViewer()) return null
  return (
    <button type="button" className="plus-button" aria-label={label} title={label} onClick={onClick}>
      <PlusIcon className="glyph" weight="bold" aria-hidden="true" />
    </button>
  )
}
