import type { ReactNode } from 'react'

/** Строка выбора со значком: маленькая подпись сверху, поле под ней. */
export function Pick({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <label className="pick">
      <span className="tile" aria-hidden="true">{icon}</span>
      <span>{label}{children}</span>
    </label>
  )
}
