import { convertSaldo, isFromSaldo, OLD_CATEGORY, parseSaldo, type SaldoData } from '../domain/saldo'
import { effectiveRates, fetchRateHistory, RATES_BASE, type ManualRates } from '../domain/rates'
import { latestRates } from './actions'
import type { FinanceDb } from './db'

export interface SaldoFile extends SaldoData {
  /** Сколько операций пересчитано по сегодняшнему курсу. */
  approx: number
  /** Первый перенос: всё, что было в приложении, убирается. */
  first: boolean
}

/** Читает файл Saldo и готовит данные, ничего не записывая. */
export async function readSaldo(db: FinanceDb, source: string): Promise<SaldoFile> {
  const rows = parseSaldo(source)
  const base = (await db.settings.get('baseCurrency'))?.value ?? 'USD'
  const manual: ManualRates = JSON.parse((await db.settings.get('manualRates'))?.value ?? '{}')
  const current = effectiveRates(await latestRates(db), manual)
  const dates = rows.map((r) => r.date).sort()
  const quotes = [...new Set([base, ...rows.map((r) => r.currency)])].filter((c) => c !== RATES_BASE)
  // Без сети суммы пересчитываются по последнему известному курсу.
  const history = quotes.length ? await fetchRateHistory(dates[0], dates.at(-1)!, quotes).catch(() => undefined) : undefined
  const accounts = await db.accounts.toArray()
  const first = !accounts.some(isFromSaldo)
  const data = convertSaldo(rows, {
    base, accounts: first ? [] : accounts, categories: first ? [] : await db.categories.toArray(),
    ratesFor: (date) => {
      const table = history?.(date)
      return table && quotes.every((c) => table.rates[c]) ? { rates: table, approx: false } : { rates: current, approx: true }
    },
  })
  return { ...data, first, approx: data.operations.filter((o) => o.rateApprox).length }
}

/**
 * Заменяет счета и операции. Первый перенос начинает с чистого листа, при следующих
 * категории, бюджеты и цели остаются.
 */
export async function importSaldo(db: FinanceDb, data: SaldoFile): Promise<void> {
  await db.transaction('rw', [db.accounts, db.operations, db.categories, db.goals, db.categoryPlans, db.months, db.allocations], async () => {
    if (data.first)
      for (const table of [db.categories, db.goals, db.categoryPlans, db.months, db.allocations]) await table.clear()
    await db.accounts.clear()
    await db.operations.clear()
    await db.accounts.bulkAdd(data.accounts)
    await db.operations.bulkAdd(data.operations)
    await db.categories.delete(OLD_CATEGORY)
    await db.categories.bulkPut(data.categories)
    const ids = new Set(data.accounts.map((a) => a.id))
    await db.goals.filter((g) => !!g.accountId && !ids.has(g.accountId)).modify((g) => { delete g.accountId })
  })
}
