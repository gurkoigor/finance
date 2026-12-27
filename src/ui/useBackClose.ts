import { useEffect, useRef } from 'react'

interface Watcher {
  onclose: (() => void) | null
  destroy(): void
}

/**
 * Системная «Назад» на Android (и Esc на компьютере) закрывает верхнюю открытую форму,
 * а не уводит из приложения. Где браузер этого не умеет, ничего не меняется.
 */
export function useBackClose(close: () => void) {
  const latest = useRef(close)
  latest.current = close

  useEffect(() => {
    const CloseWatcher = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher
    if (!CloseWatcher) return
    let watcher: Watcher
    let timer = 0
    const arm = () => {
      watcher = new CloseWatcher()
      watcher.onclose = () => {
        latest.current()
        // Форма могла остаться открытой (отказ от «выйти без сохранения») — следим дальше.
        timer = window.setTimeout(arm)
      }
    }
    arm()
    return () => {
      clearTimeout(timer)
      watcher.destroy()
    }
  }, [])
}
