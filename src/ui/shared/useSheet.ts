import { useCallback, useEffect, useState } from 'react'
import { useBackClose } from './useBackClose'

/** Сколько открытых окон держат этот кусок страницы недоступным. */
const covered = new WeakMap<Element, number>()
/** Куда вернуть фокус после окна: чем его открыли, потом чем открыли то, что под ним. */
const openers = new WeakMap<Element, HTMLElement[]>()

/** Всё, кроме самого окна, недоступно клавиатуре и экранному диктору. Возвращает отмену. */
function cover(sheet: Element) {
  const own: Element[] = []
  for (let el = sheet; el.parentElement && el !== document.body; el = el.parentElement)
    for (const other of el.parentElement.children) {
      const count = covered.get(other) ?? 0
      // Недоступное и без нас остаётся таким после закрытия.
      if (other === el || (!count && other.hasAttribute('inert'))) continue
      covered.set(other, count + 1)
      other.setAttribute('inert', '')
      own.push(other)
    }
  return () => {
    for (const el of own) {
      const count = covered.get(el)! - 1
      covered.set(el, count)
      if (!count) el.removeAttribute('inert')
    }
  }
}

/** Что было в фокусе, когда окно открывали, и запасные места, если этого уже не будет на экране. */
function whereFrom(): HTMLElement[] {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || active === document.body) return []
  const under = active.closest<HTMLElement>('[aria-modal="true"]')
  return [active, ...(under ? [under, ...(openers.get(under) ?? [])] : [])]
}

/**
 * Окно на весь экран: форма или выбор. «Назад» его закрывает, фокус переходит внутрь
 * и не уходит под него, а после закрытия возвращается на то, чем окно открыли.
 */
export function useSheet(close: () => void, label: string) {
  useBackClose(close)
  const [from] = useState(whereFrom)

  useEffect(() => () => {
    // Вместо этого окна могло открыться следующее: фокус уже в нём.
    if (document.activeElement && document.activeElement !== document.body) return
    for (const el of from) {
      el.focus({ preventScroll: true })
      if (document.activeElement === el) return
    }
  }, [from])

  const ref = useCallback((sheet: HTMLElement | null) => {
    if (!sheet) return
    openers.set(sheet, from)
    const uncover = cover(sheet)
    if (!sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true })
    return uncover
  }, [from])

  return { ref, role: 'dialog', 'aria-modal': true, 'aria-label': label, tabIndex: -1 } as const
}
