import { PlusIcon } from '@phosphor-icons/react'

/** Большая кнопка справа от меню: добавить операцию из любого раздела. */
export function AddButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="fab" aria-label="Добавить операцию" onClick={onClick}>
      <PlusIcon weight="bold" aria-hidden="true" />
    </button>
  )
}
