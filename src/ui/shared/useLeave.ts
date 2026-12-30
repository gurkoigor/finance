import { useState } from 'react'

/** Закрывает форму; если в ней что-то изменили, сначала спрашивает. values — всё, что человек мог ввести. */
export function useLeave(values: unknown[], onDone: () => void) {
  const now = JSON.stringify(values)
  const [start] = useState(now)
  return () => {
    if (now === start || confirm('Выйти без сохранения? Изменения пропадут.')) onDone()
  }
}
