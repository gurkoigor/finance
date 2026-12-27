import { InfoIcon } from '@phosphor-icons/react'
import { useRef, type ReactNode } from 'react'

/** Значок «i»: подробности открываются в окне, а не занимают место на экране. */
export function InfoButton({ title, children }: { title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)

  return (
    <>
      <button type="button" className="info" aria-label={`Подробнее: ${title}`} onClick={() => dialog.current?.showModal()}>
        <InfoIcon className="glyph" />
      </button>
      {/* Нажатие мимо окна закрывает его. */}
      <dialog ref={dialog} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        <div>
          <h2>{title}</h2>
          {children}
          <form method="dialog"><button className="primary">Понятно</button></form>
        </div>
      </dialog>
    </>
  )
}
