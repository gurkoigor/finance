import { useEffect, useState } from 'react'
import { today } from './shared/dates'

/**
 * Телефон будит приложение из памяти без перезагрузки, иногда на следующий день.
 * Возвращает сегодняшнюю дату и перерисовывает экран, если она сменилась.
 */
export function useFreshDay(onReturn: () => void): string {
  const [day, setDay] = useState(today)
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return
      setDay(today())
      onReturn()
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [onReturn])
  return day
}
