import { useEffect, useState } from 'react'
import { ratesOn } from '../../db/actions'
import { db } from '../../db/db'
import { monthEnd } from '../../domain/history'
import type { Currency, Month, RateTable } from '../../domain/types'

/**
 * Курсы на конец прошлых месяцев (загружаются один раз и остаются на устройстве),
 * для текущего — те же, что в общем балансе.
 */
export function useMonthRates(
  months: Month[], needed: Currency[], current?: RateTable,
) {
  const past = months.slice(0, -1)
  const currencies = [...new Set(needed)].sort()
  const key = `${past.join()}:${currencies.join()}`
  const [loaded, setLoaded] = useState<{ key: string; tables: Map<Month, RateTable | undefined> }>()

  useEffect(() => {
    let stale = false
    // Один вид валюты — переводить нечего и спрашивать тоже.
    void Promise.all(past.map(async (m) =>
      [m, currencies.length > 1 ? await ratesOn(db, monthEnd(m), currencies) : undefined] as const,
    )).then((entries) => {
      if (!stale) setLoaded({ key, tables: new Map(entries) })
    })
    return () => {
      stale = true
    }
  }, [key])

  const ratesFor = (month: Month): RateTable | undefined => {
    if (month === months.at(-1)) return current
    return loaded?.tables.get(month)
  }
  return { ratesFor, loading: loaded?.key !== key }
}
