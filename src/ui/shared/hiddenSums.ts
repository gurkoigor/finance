import { useSyncExternalStore } from 'react'

/** Настройка своя у каждого устройства и переживает перезапуск: иначе суммы появились бы сами при показе. */
const KEY = 'hide-sums'
const listeners = new Set<() => void>()
let hidden = typeof window !== 'undefined' && localStorage.getItem(KEY) === '1'

export const sumsHidden = () => hidden

export function hideSums(next: boolean) {
  hidden = next
  if (typeof window !== 'undefined') {
    if (next) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  }
  for (const listener of listeners) listener()
}

export const useSumsHidden = () => useSyncExternalStore((listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}, sumsHidden)
