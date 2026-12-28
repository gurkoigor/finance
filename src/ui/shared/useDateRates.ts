import { useEffect, useState } from 'react'
import { ratesOn } from '../../db/actions'
import { db } from '../../db/db'
import type { RateTable } from '../../domain/types'
import { today } from './dates'

/**
 * Курсы для даты операции. Сегодняшние — те же, что в общем балансе;
 * прошлые загружаются, а без сети берутся текущие с пометкой approx. Для будущей даты курс тоже примерный.
 */
export function useDateRates(date: string, needed: string[], current?: RateTable) {
  const past = date < today()
  const key = `${date}:${[...new Set(needed)].sort().join()}`
  const [loaded, setLoaded] = useState<{ key: string; table?: RateTable }>()

  useEffect(() => {
    if (!past || !date) return
    let stale = false
    void ratesOn(db, date, needed).then((table) => {
      if (!stale) setLoaded({ key, table })
    })
    return () => {
      stale = true
    }
  }, [key, past])

  if (!past) return { rates: current, approx: date > today(), loading: false }
  if (loaded?.key !== key) return { rates: undefined, approx: false, loading: true }
  return { rates: loaded.table ?? current, approx: !loaded.table, loading: false }
}
