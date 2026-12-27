import { PlusIcon } from '@phosphor-icons/react'
/** Плавающая кнопка над нижним меню: добавить операцию одним касанием. */
export function AddButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="fab" aria-label="Добавить операцию" onClick={onClick}>
      <PlusIcon weight="bold" aria-hidden="true" />
    </button>
  )
}
