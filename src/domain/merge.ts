import type { BackupData } from './backup'
import { keepSources } from './goals'
import type { Account, Operation } from './types'

/** Без порядка полей: после правки он другой, а запись та же. */
const canonical = (value: unknown): string => JSON.stringify(value, (_, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v) ?? ''
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b)

/** Что вводят люди. Курсы и даты копий у каждого телефона свои. */
type Table = Exclude<keyof BackupData, 'rates' | 'settings'>
const KEYS: Record<Table, (row: never) => string> = {
  accounts: (r: { id: string }) => r.id,
  // Перевод и его комиссия — одно целое: иначе от удалённого перевода осталась бы чужая правка комиссии.
  operations: (r: Operation) => r.feeOf ?? r.id,
  categories: (r: { id: string }) => r.id,
  budgets: (r: { id: string }) => r.id,
  goals: (r: { id: string }) => r.id,
  allocations: (r: { budgetId: string; month: string }) => `${r.budgetId}|${r.month}`,
  categoryPlans: (r: { categoryId: string; month: string }) => `${r.categoryId}|${r.month}`,
  months: (r: { month: string }) => r.month,
}
/** У них правки разных полей складываются: один переименовал счёт, другой убрал его из общего баланса. */
const BY_FIELD = new Set<Table>(['accounts', 'categories'])

type Row = Record<string, unknown>
const isShared = (s: { key: string }) => s.key === 'baseCurrency' || s.key === 'manualRates'
export const baseCurrencyOf = (data: BackupData) => data.settings.find((s) => s.key === 'baseCurrency')?.value

export const sameData = (a: BackupData, b: BackupData) =>
  (Object.keys(KEYS) as Table[]).every((t) => same(group(a, t), group(b, t))) && baseCurrencyOf(a) === baseCurrencyOf(b)

function group(data: BackupData, table: Table): Record<string, Row[]> {
  const result: Record<string, Row[]> = {}
  for (const row of data[table] as unknown as Row[]) (result[KEYS[table](row as never)] ??= []).push(row)
  for (const rows of Object.values(result)) rows.sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1))
  return result
}

function mergeFields([base]: Row[], [local]: Row[], [remote]: Row[]): Row[] {
  const result: Row = {}
  for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const value = same(local[key], base[key]) ? remote[key] : local[key]
    if (value !== undefined) result[key] = value
  }
  return [result]
}

/**
 * Складывает изменения двух телефонов, сделанные после последней общей версии (base).
 * Одну и ту же запись поправили оба — остаётся своя правка: она синхронизируется последней.
 * Один удалил, другой поправил — запись остаётся: лишнее удалить легче, чем вспомнить пропавшее.
 */
export function mergeData(base: BackupData, local: BackupData, remote: BackupData): BackupData {
  const merged = Object.fromEntries((Object.keys(KEYS) as Table[]).map((table) => {
    const [was, own, other] = [base, local, remote].map((data) => group(data, table))
    const rows = [...new Set([...Object.keys(other), ...Object.keys(own)])].flatMap((key) => {
      if (same(own[key], was[key])) return other[key] ?? []
      if (same(other[key], was[key])) return own[key] ?? []
      if (own[key] && other[key] && was[key] && BY_FIELD.has(table)) return mergeFields(was[key], own[key], other[key])
      return own[key] ?? other[key] ?? []
    })
    return [table, rows]
  })) as unknown as BackupData

  const changedBase = baseCurrencyOf(local) !== baseCurrencyOf(base)
  const rates = new Map([...remote.rates, ...local.rates].map((r) => [`${r.date}|${r.base}`, r]))
  return repair({
    ...merged,
    rates: [...rates.values()],
    settings: [...local.settings.filter((s) => !isShared(s)), ...(changedBase ? local : remote).settings.filter(isShared)],
  }, [local, remote, base])
}

/** Один убрал то, чем другой в это время воспользовался: возвращаем нужное и снимаем пустые ссылки. */
function repair(data: BackupData, sources: BackupData[]): BackupData {
  const accounts = new Map(data.accounts.map((a) => [a.id, a]))
  for (const { accountId, currency } of data.operations.flatMap((o) => o.legs)) {
    const account: Account | undefined = accounts.get(accountId)
      ?? sources.flatMap((s) => s.accounts).find((a) => a.id === accountId)
    if (!account) continue
    accounts.set(accountId, account.currencies.includes(currency) ? account
      : { ...account, currencies: [...account.currencies, currency], opening: { [currency]: 0, ...account.opening } })
  }
  const categories = new Set(data.categories.map((c) => c.id))
  return {
    ...data,
    accounts: [...accounts.values()],
    operations: data.operations.map((o) => {
      const { property, ...rest } = o
      return {
        ...(property && !accounts.has(property) ? rest : o),
        parts: o.parts.map((p) => (!p.categoryId || categories.has(p.categoryId) ? p : { ...p, categoryId: '' })),
      }
    }),
    categoryPlans: data.categoryPlans.filter((p) => categories.has(p.categoryId)),
    goals: data.goals.map((g) => keepSources(g, (id) => accounts.has(id))),
  }
}
