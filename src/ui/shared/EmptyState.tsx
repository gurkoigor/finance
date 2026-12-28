import { ArrowRightIcon, WalletIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

export function EmptyState({
  title,
  text,
  action,
  onAction,
  icon,
}: {
  title: string
  text: string
  action: string
  onAction: () => void
  icon?: ReactNode
}) {
  return (
    <section className="card empty-state">
      <span className="empty-art" aria-hidden="true">{icon ?? <WalletIcon weight="duotone" />}</span>
      <h2>{title}</h2>
      <p className="muted">{text}</p>
      <button className="primary with-icon" onClick={onAction}>
        {action}<ArrowRightIcon className="glyph" weight="bold" />
      </button>
    </section>
  )
}
