import { validateOperation } from './ledger'
import type {
  Account, Allocation, Budget, Category, CategoryPlan, MonthPlan, Operation, RateTable, Goal,
} from './types'

export const BACKUP_VERSION = 2

export interface BackupData {
  accounts: Account[]
  operations: Operation[]
  categories: Category[]
  budgets: Budget[]
  allocations: Allocation[]
  categoryPlans: CategoryPlan[]
  months: MonthPlan[]
  rates: RateTable[]
  settings: { key: string; value: string }[]
  goals: Goal[]
}

export interface Backup {
  app: 'finance'
  version: number
  exportedAt: string
  data: BackupData
}

type Check = (value: unknown) => boolean
type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const text: Check = (v) => typeof v === 'string'
const filled: Check = (v) => typeof v === 'string' && v !== ''
const int: Check = (v) => Number.isSafeInteger(v)
const count: Check = (v) => Number.isSafeInteger(v) && (v as number) >= 0
const month: Check = (v) => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v)
const day: Check = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const flag: Check = (v) => typeof v === 'boolean'
const optional = (check: Check): Check => (v) => v === undefined || check(v)
const list = (check: Check): Check => (v) => Array.isArray(v) && v.every(check)
const record = (check: Check): Check => (v) => isObj(v) && Object.values(v).every(check)
const shape = (fields: Record<string, Check>): Check => (v) =>
  isObj(v) && Object.entries(fields).every(([key, check]) => check(v[key]))

const rateTable = shape({
  date: day, base: filled, source: text, rates: record((v) => typeof v === 'number' && v > 0),
})
const json = (check: Check): Check => (v) => {
  try {
    return typeof v === 'string' && check(JSON.parse(v))
  } catch {
    return false
  }
}
const SETTINGS: Record<string, Check> = {
  baseCurrency: filled,
  manualRates: json(record((v) => typeof v === 'number' && v > 0)),
  latestRates: json(rateTable),
  ratesFetchedAt: text,
  lastBackupAt: text,
}

const TABLES: Record<keyof BackupData, [title: string, check: Check]> = {
  accounts: ['счета', shape({
    id: filled, name: filled, currencies: list(filled), opening: record(int), order: int, archived: flag, openingDate: optional(text), credit: optional(flag),
    group: optional(text), inBalance: optional(flag), tax: optional((v) => typeof v === 'number' && v >= 0 && v <= 100),
  })],
  operations: ['операции', shape({
    id: filled, date: day, note: text, createdAt: int, rateApprox: flag,
    kind: (v) => v === 'expense' || v === 'income' || v === 'transfer' || v === 'fix',
    legs: list(shape({ accountId: filled, currency: filled, amount: int })),
    parts: list(shape({
      categoryId: text, budgetId: optional(text), amount: int, originalAmount: optional(int), baseAmount: int,
      entered: optional(shape({ currency: filled, amount: int })),
    })),
    original: optional(shape({ currency: filled, amount: int })),
    goals: optional(list(shape({ goalId: filled, accountId: filled, currency: filled, amount: int }))),
    feeOf: optional(filled), withheld: optional(int), correction: optional(flag), property: optional(filled),
  })],
  categories: ['категории', shape({
    id: filled, name: filled, order: int, budgetId: optional(text), icon: optional(text),
    kind: (v) => v === 'expense' || v === 'income',
  })],
  budgets: ['бюджеты', shape({ id: filled, name: filled, order: int })],
  allocations: ['суммы бюджетов', shape({ budgetId: filled, month, amount: count })],
  categoryPlans: ['планы категорий', shape({ categoryId: filled, month, amount: count })],
  months: ['ожидаемый доход', shape({ month, expectedIncome: count, expenseLimit: optional(count) })],
  goals: ['цели', shape({
    id: filled, name: filled, currency: filled, target: count, saved: int, order: int,
    deadline: optional(month), accountId: optional(text), part: optional(flag), ahead: optional(flag),
    more: optional(list(shape({ accountId: filled, part: optional(flag), saved: int }))),
  })],
  rates: ['курсы', rateTable],
  settings: ['настройки', (v) => isObj(v) && typeof v.key === 'string' && !!SETTINGS[v.key]?.(v.value)],
}

/** Разбирает файл копии. Всё, что не прошло проверку, в базу не попадает. */
export function parseBackup(source: string): Backup {
  let file: unknown
  try {
    file = JSON.parse(source)
  } catch {
    throw new Error('Это не файл резервной копии')
  }
  if (!isObj(file) || file.app !== 'finance' || !isObj(file.data) || typeof file.exportedAt !== 'string')
    throw new Error('Это не файл резервной копии')
  // В копиях версии 1 целей ещё не было.
  if (file.version === 1) file.data.goals ??= []
  else if (file.version !== BACKUP_VERSION)
    throw new Error('Копия сделана другой версией приложения. Обновите приложение.')

  for (const [name, [title, check]] of Object.entries(TABLES))
    if (!list(check)(file.data[name])) throw new Error(`Файл повреждён: ${title}`)

  const backup = file as unknown as Backup
  for (const op of backup.data.operations) {
    const [error] = validateOperation(op, backup.data.accounts)
    if (error) throw new Error(`Файл повреждён: операция ${op.date}, ${error.toLowerCase()}`)
  }
  return backup
}
