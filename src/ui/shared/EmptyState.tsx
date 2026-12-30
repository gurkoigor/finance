import { ArrowRightIcon, WalletIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { useViewer } from './viewer'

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
  const viewer = useViewer()
  return (
    <section className="card empty-state">
      <span className="empty-art" aria-hidden="true">{icon ?? <WalletIcon weight="duotone" />}</span>
      <h2>{title}</h2>
      <p className="muted">{text}</p>
      {!viewer && (
        <button className="primary with-icon" onClick={onAction}>
          {action}<ArrowRightIcon className="glyph" weight="bold" />
        </button>
      )}
    </section>
  )
}
