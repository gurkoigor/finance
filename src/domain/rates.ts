import { convertAmount } from './money'
import type { Currency, IsoDate, RateTable } from './types'

/** Все таблицы запрашиваются к USD: сервис не узнаёт ни суммы, ни вашу основную валюту. */
export const RATES_BASE = 'USD'

export type ManualRates = Record<Currency, number>

const valid = (rate: unknown): rate is number => typeof rate === 'number' && Number.isFinite(rate) && rate > 0

async function getJson(url: string, fetchFn: typeof fetch): Promise<unknown> {
  const res = await fetchFn(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Сервис курсов ответил ${res.status}`)
  return res.json()
}

async function frankfurter(date: IsoDate | undefined, fetchFn: typeof fetch): Promise<RateTable> {
  const query = date ? `&date=${date}` : ''
  const rows = (await getJson(`https://api.frankfurter.dev/v2/rates?base=${RATES_BASE}${query}`, fetchFn)) as
    { date: string; quote: string; rate: number }[]
  const good = rows.filter((r) => valid(r.rate))
  if (!good.length) throw new Error('Пустой ответ сервиса курсов')
  // Часть банков публикует курс «на завтра» — такую дату пользователю не показываем.
  const cap = date ?? new Date().toISOString().slice(0, 10)
  return {
    date: good.reduce((max, r) => (r.date > max && r.date <= cap ? r.date : max), '') || cap,
    base: RATES_BASE,
    rates: Object.fromEntries(good.map((r) => [r.quote, r.rate])),
    source: 'frankfurter',
  }
}

async function currencyApi(date: IsoDate | undefined, fetchFn: typeof fetch): Promise<RateTable> {
  const body = (await getJson(
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date ?? 'latest'}/v1/currencies/usd.min.json`,
    fetchFn,
  )) as { date: string; usd: Record<string, number> }
  const rates = Object.fromEntries(
    Object.entries(body.usd).filter(([, r]) => valid(r)).map(([c, r]) => [c.toUpperCase(), r]),
  )
  return { date: body.date, base: RATES_BASE, rates, source: 'currency-api' }
}

/**
 * Курсы на дату (без даты — последние). Основной источник — Frankfurter; запасной
 * спрашивается, если основной недоступен или в нём нет нужной валюты.
 */
export async function fetchRates(
  needed: Currency[],
  date?: IsoDate,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Promise<RateTable> {
  let main: RateTable | undefined
  try {
    main = await frankfurter(date, fetchFn)
  } catch {
    return currencyApi(date, fetchFn)
  }
  const lacking = needed.filter((c) => c !== RATES_BASE && !main.rates[c])
  if (!lacking.length) return main
  try {
    const extra = await currencyApi(date, fetchFn)
    for (const c of lacking) if (extra.rates[c]) main.rates[c] = extra.rates[c]
  } catch {
    // Остальные курсы всё равно пригодятся.
  }
  return main
}

/** Курсы за весь промежуток одним запросом. В дни без курса берётся последний прежний. */
export async function fetchRateHistory(
  from: IsoDate, to: IsoDate, quotes: Currency[], fetchFn: typeof fetch = (...args) => fetch(...args),
): Promise<(date: IsoDate) => RateTable | undefined> {
  const rows = (await getJson(
    `https://api.frankfurter.dev/v2/rates?base=${RATES_BASE}&from=${from}&to=${to}&quotes=${quotes.join()}`, fetchFn,
  )) as { date: string; quote: string; rate: number }[]
  const days = new Map<IsoDate, Record<Currency, number>>()
  for (const r of rows) if (valid(r.rate)) days.set(r.date, { ...days.get(r.date), [r.quote]: r.rate })
  const known = [...days.keys()].sort()
  return (date) => {
    const day = known.filter((d) => d <= date).at(-1)
    return day ? { date, base: RATES_BASE, source: 'frankfurter', rates: days.get(day)! } : undefined
  }
}

export const rateOf = (table: RateTable | undefined, currency: Currency): number | undefined =>
  currency === table?.base ? 1 : table?.rates[currency]

/** null, если нужного курса нет. */
export function convertWith(
  table: RateTable | undefined,
  amount: number,
  from: Currency,
  to: Currency,
): number | null {
  if (from === to) return amount
  const a = rateOf(table, from)
  const b = rateOf(table, to)
  return a && b ? convertAmount(amount, from, to, a, b) : null
}

/** Ручные курсы (единиц валюты за 1 USD) важнее загруженных. */
export function effectiveRates(table: RateTable | undefined, manual: ManualRates): RateTable | undefined {
  if (!table && !Object.keys(manual).length) return undefined
  return {
    date: table?.date ?? '',
    base: RATES_BASE,
    source: table?.source ?? 'manual',
    rates: { ...table?.rates, ...manual },
  }
}
