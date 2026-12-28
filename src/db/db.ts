import Dexie, { type EntityTable, type Table } from 'dexie'
import { budgetOfPart, REST_BUDGET_ID, validateOperation } from '../domain/ledger'
import type {
  Account, Allocation, Budget, Category, CategoryPlan, Goal, IsoDate, Month, MonthPlan, Operation, RateTable,
} from '../domain/types'

export interface Setting {
  /** manualRates — курсы, которые раньше вводили вручную: больше не используются, но встречаются в старых данных. */
  key: 'baseCurrency' | 'manualRates' | 'ratesFetchedAt' | 'latestRates' | 'lastBackupAt'
  value: string
}

/**
 * Удаляет категорию, не меняя историю: операции остаются без категории, но в прежнем бюджете,
 * а запланированные на неё суммы переходят в сумму бюджета «сверх категорий».
 * Вызывается внутри транзакции с этими четырьмя таблицами.
 */
export async function removeCategory(table: (name: string) => Table, id: string): Promise<void> {
  const budgetId = ((await table('categories').get(id)) as Category | undefined)?.budgetId
  await table('operations').toCollection().modify((op: Operation) => {
    for (const part of op.parts) {
      if (part.categoryId !== id) continue
      part.categoryId = ''
      if (part.budgetId === undefined && budgetId) part.budgetId = budgetId
    }
  })
  const plans = (await table('categoryPlans').filter((p: CategoryPlan) => p.categoryId === id).toArray()) as CategoryPlan[]
  const target = budgetOfPart(undefined, budgetId)
  for (const plan of plans) {
    const current = ((await table('allocations').get([target, plan.month])) as Allocation | undefined)?.amount ?? 0
    await table('allocations').put({ budgetId: target, month: plan.month, amount: current + plan.amount })
    await table('categoryPlans').delete([id, plan.month])
  }
  await table('categories').delete(id)
}

const REST_BUDGET: Budget = { id: REST_BUDGET_ID, name: 'Остальное', order: 10_000 }

/** Заводит «Остальное» и снимает с операций ссылки на удалённые бюджеты. Вызывается в транзакции. */
export async function ensureRestBudget(table: (name: string) => Table): Promise<void> {
  if (!(await table('budgets').get(REST_BUDGET_ID))) await table('budgets').add({ ...REST_BUDGET })
  const known = new Set(((await table('budgets').toArray()) as Budget[]).map((b) => b.id))
  await table('operations').toCollection().modify((op: Operation) => {
    for (const part of op.parts) if (part.budgetId !== undefined && !known.has(part.budgetId)) delete part.budgetId
  })
}

export class FinanceDb extends Dexie {
  accounts!: EntityTable<Account, 'id'>
  operations!: EntityTable<Operation, 'id'>
  categories!: EntityTable<Category, 'id'>
  budgets!: EntityTable<Budget, 'id'>
  allocations!: Table<Allocation, [string, Month]>
  rates!: Table<RateTable, [IsoDate, string]>
  categoryPlans!: Table<CategoryPlan, [string, Month]>
  months!: EntityTable<MonthPlan, 'month'>
  goals!: EntityTable<Goal, 'id'>
  settings!: EntityTable<Setting, 'key'>
  /** Только для этого устройства: вход в Dropbox и ключ шифрования. В копии не попадает. */
  sync!: Table<{ key: string; value: unknown }, string>

  constructor(name = 'finance') {
    super(name)
    // Изменения схемы — только новой версией с миграцией, эту не править после релиза.
    this.version(1).stores({
      accounts: 'id, order',
      operations: 'id, date',
      categories: 'id, order',
      budgets: 'id, order',
      allocations: '[budgetId+month], month',
      rates: '[date+base]',
      settings: 'key',
    })
    // v2: основная валюта по умолчанию — USD (если операций ещё не было).
    this.version(2).upgrade(async (tx) => {
      if ((await tx.table('operations').count()) === 0)
        await tx.table('settings').put({ key: 'baseCurrency', value: 'USD' })
    })
    // v3: у категорий появился бюджет; связываем очевидные пары из начального набора.
    this.version(3).upgrade(async (tx) => {
      for (const [id, name, budgetId] of [['category-4', 'Налоги', 'budget-0'], ['category-1', 'Жильё', 'budget-1']])
        await tx.table('categories').where('id').equals(id)
          .modify((c: Category) => { if (c.name === name) c.budgetId ??= budgetId })
    })
    // v4: суммы по категориям и ожидаемый доход на месяц.
    this.version(4).stores({ categoryPlans: '[categoryId+month], month', months: 'month' })
    // v5: «Прочее» убрано из начального набора. Переименованную пользователем категорию не трогаем.
    this.version(5).upgrade(async (tx) => {
      const other = (await tx.table('categories').get('category-5')) as Category | undefined
      if (other?.name === 'Прочее') await removeCategory((n) => tx.table(n), other.id)
    })
    // v6: расходов вне бюджетов больше нет.
    this.version(6).upgrade((tx) => ensureRestBudget((n) => tx.table(n)))
    // v7: синхронизация через Dropbox.
    this.version(7).stores({ sync: 'key' })
    // v8: накопительные цели.
    this.version(8).stores({ goals: 'id, order' })
    this.on('populate', (tx) => {
      tx.table('budgets').add({ ...REST_BUDGET })
      tx.table('settings').add({ key: 'baseCurrency', value: 'USD' })
      tx.table('budgets').bulkAdd(
        ['Налоги', 'Аренда', 'Семья'].map((n, order) => ({ id: `budget-${order}`, name: n, order })),
      )
      const categories: [string, Category['kind']][] = [
        ['Продукты', 'expense'], ['Жильё', 'expense'], ['Транспорт', 'expense'],
        ['Здоровье', 'expense'], ['Налоги', 'expense'],
        ['Зарплата', 'income'], ['Прочий доход', 'income'],
      ]
      tx.table('categories').bulkAdd(
        categories.map(([n, kind], order) => ({
          // Номер 5 занимало «Прочее»: id остальных не меняются.
          id: `category-${order < 5 ? order : order + 1}`, name: n, kind, order,
          ...(kind === 'expense' && n === 'Налоги' ? { budgetId: 'budget-0' } : {}),
          ...(n === 'Жильё' ? { budgetId: 'budget-1' } : {}),
        })),
      )
    })
  }

  /** Единственный путь записи операции: с проверкой и в одной транзакции. */
  async saveOperation(op: Operation): Promise<void> {
    await this.transaction('rw', this.accounts, this.operations, async () => {
      const errors = validateOperation(op, await this.accounts.toArray())
      if (errors.length) throw new Error(errors.join('; '))
      await this.operations.put(op)
    })
  }
}

export const db = new FinanceDb()
