import { convertSaldo, isFromSaldo, OLD_CATEGORY, parseSaldo, type SaldoData } from '../domain/saldo'
import { convertWith, effectiveRates, fetchRateHistory, RATES_BASE, type ManualRates } from '../domain/rates'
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
 * категории, бюджеты и цели остаются. Пометки целей переходят на те же операции, а если операции
 * больше нет, отложенное остаётся в самой цели.
 */
export async function importSaldo(db: FinanceDb, data: SaldoFile): Promise<void> {
  const rates = effectiveRates(await latestRates(db), JSON.parse((await db.settings.get('manualRates'))?.value ?? '{}') as ManualRates)
  await db.transaction('rw', [db.accounts, db.operations, db.categories, db.goals, db.categoryPlans, db.months, db.allocations], async () => {
    if (data.first)
      for (const table of [db.categories, db.goals, db.categoryPlans, db.months, db.allocations]) await table.clear()
    const marked = data.first ? [] : await db.operations.filter((o) => !!o.goals?.length).toArray()
    const fresh = new Map(data.operations.map((o) => [o.id, o]))
    const goals = new Map((await db.goals.toArray()).map((g) => [g.id, g]))
    for (const { id, goals: marks = [] } of marked)
      for (const m of marks) {
        const op = fresh.get(id)
        const goal = goals.get(m.goalId)
        if (!goal) continue
        // Сумму или счёт могли поправить в Saldo: пометка остаётся, только если ещё помещается.
        if (op?.legs.some((l) => l.accountId === m.accountId && l.currency === m.currency
          && Math.sign(l.amount) === Math.sign(m.amount) && Math.abs(l.amount) >= Math.abs(m.amount)))
          fresh.set(id, { ...op, goals: [...(op.goals ?? []), m] })
        else if (m.accountId === goal.accountId)
          goal.saved += convertWith(rates, m.amount, m.currency, goal.currency) ?? 0
      }
    await db.goals.bulkPut([...goals.values()])
    await db.accounts.clear()
    await db.operations.clear()
    await db.accounts.bulkAdd(data.accounts)
    await db.operations.bulkAdd([...fresh.values()])
    await db.categories.delete(OLD_CATEGORY)
    await db.categories.bulkPut(data.categories)
    const ids = new Set(data.accounts.map((a) => a.id))
    await db.goals.filter((g) => !!g.accountId && !ids.has(g.accountId)).modify((g) => { delete g.accountId; delete g.part })
  })
}
