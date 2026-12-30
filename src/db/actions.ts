import { groupOf, isMoney } from '../domain/accountGroups'
import { buildOperation } from '../domain/entry'
import { keepSources, sourcesOf } from '../domain/goals'
import { splitPlanned } from '../domain/history'
import { accountBalances, paidBalances } from '../domain/ledger'
import { fetchRates, RATES_BASE } from '../domain/rates'
import type { Account, Category, Goal, Currency, IsoDate, Month, Operation, RateTable } from '../domain/types'
import { removeCategory, type FinanceDb } from './db'

/** randomUUID есть только по HTTPS, а по домашней сети приложение открывается по HTTP. */
export const newId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

const todayIso = () => new Date().toLocaleDateString('sv-SE')

/** Операции, которые уже наступили: остаток на сегодня считается по ним. */
const happened = async (db: FinanceDb) => splitPlanned(await db.operations.toArray(), todayIso())

const usedCurrencies = async (db: FinanceDb, accountId: string): Promise<Set<Currency>> =>
  new Set(
    (await db.operations.toArray())
      .flatMap((op) => op.legs)
      .filter((leg) => leg.accountId === accountId)
      .map((leg) => leg.currency),
  )

export async function saveAccount(db: FinanceDb, account: Account): Promise<void> {
  if (!account.name.trim()) throw new Error('Введите название счёта')
  if (!account.currencies.length) throw new Error('Добавьте хотя бы одну валюту')
  if (new Set(account.currencies).size !== account.currencies.length) throw new Error('Валюта указана дважды')
  await db.transaction('rw', db.accounts, db.operations, async () => {
    for (const c of await usedCurrencies(db, account.id))
      if (!account.currencies.includes(c)) throw new Error(`Нельзя убрать ${c}: по ней есть операции`)
    const existing = await db.accounts.get(account.id)
    // Новый счёт не должен появляться задним числом в прошлых месяцах.
    const openingDate = existing ? existing.openingDate : new Date().toLocaleDateString('sv-SE')
    await db.accounts.put({ ...account, name: account.name.trim(), openingDate })
  })
}

/**
 * Закрытый счёт уходит в архив с нулём. Если деньги остались, остаток списывается: это не расход,
 * но в общем балансе и в капитале его больше нет.
 */
export async function archiveAccount(db: FinanceDb, account: Account): Promise<void> {
  await db.transaction('rw', db.accounts, db.operations, async () => {
    const { operations, planned } = await happened(db)
    if (planned.some((o) => o.legs.some((l) => l.accountId === account.id)))
      throw new Error('По счёту есть операции с будущей датой — сначала удалите их или перенесите на другой счёт')
    await saveAccount(db, { ...account, archived: true })
    const own = accountBalances([account], operations).get(account.id)!
    for (const [currency, amount] of own)
      if (amount) await db.saveOperation({
        id: newId(), kind: 'fix', date: new Date().toLocaleDateString('sv-SE'), note: 'Остаток при закрытии счёта',
        createdAt: Date.now(), legs: [{ accountId: account.id, currency, amount: -amount }], parts: [], rateApprox: false,
      })
  })
}

export async function deleteAccount(db: FinanceDb, id: string): Promise<void> {
  await db.transaction('rw', db.accounts, db.operations, db.goals, async () => {
    if ((await usedCurrencies(db, id)).size)
      throw new Error('По счёту есть операции — его можно только убрать в архив')
    await db.goals.toCollection().modify((g: Goal, ref) => { ref.value = keepSources(g, (a) => a !== id) })
    await db.operations.filter((o) => o.property === id).modify((o: Operation) => { delete o.property })
    await db.accounts.delete(id)
  })
}

export async function setBaseCurrency(db: FinanceDb, currency: Currency): Promise<void> {
  await db.transaction('rw', [db.settings, db.operations, db.allocations, db.categoryPlans, db.months], async () => {
    // Суммы в основной валюте уже записаны в операциях и бюджетах.
    if (
      (await db.operations.count()) || (await db.allocations.count()) ||
      (await db.categoryPlans.count()) || (await db.months.count())
    )
      throw new Error('Основную валюту можно менять, пока нет операций и планов бюджета')
    await db.settings.put({ key: 'baseCurrency', value: currency })
  })
}

/** Курсы на прошлую дату: из кэша или из сети. undefined — получить не удалось. */
export async function ratesOn(db: FinanceDb, date: IsoDate, needed: Currency[]): Promise<RateTable | undefined> {
  const cached = await db.rates.get([date, RATES_BASE])
  if (cached && needed.every((c) => c === RATES_BASE || cached.rates[c])) return cached
  try {
    // Ключ кэша — запрошенная дата, даже если курс опубликован раньше (выходные).
    const table = { ...(await fetchRates(needed, date)), date }
    await db.rates.put(table)
    return table
  } catch {
    return cached
  }
}

const checkAmount = (amount: number) => {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Неверная сумма')
}

export async function setCategoryPlan(db: FinanceDb, categoryId: string, month: Month, amount: number): Promise<void> {
  checkAmount(amount)
  if (amount === 0) await db.categoryPlans.delete([categoryId, month])
  else await db.categoryPlans.put({ categoryId, month, amount })
}

/** Общие суммы месяца: все доходы и бюджет расходов. Пустая запись удаляется. */
export async function setMonthAmount(
  db: FinanceDb, month: Month, field: 'expectedIncome' | 'expenseLimit', amount: number,
): Promise<void> {
  checkAmount(amount)
  await db.transaction('rw', db.months, async () => {
    const next = { expectedIncome: 0, ...(await db.months.get(month)), month, [field]: amount }
    if (!next.expectedIncome && !next.expenseLimit) await db.months.delete(month)
    else await db.months.put(next)
  })
}

/** Сохраняет форму бюджета целиком или никак; непереданные поля не трогает. */
export async function saveMonthBudget(
  db: FinanceDb, month: Month,
  input: { income?: number; limit?: number; categories: Record<string, number> },
): Promise<void> {
  await db.transaction('rw', db.months, db.categoryPlans, async () => {
    if (input.income !== undefined) await setMonthAmount(db, month, 'expectedIncome', input.income)
    if (input.limit !== undefined) await setMonthAmount(db, month, 'expenseLimit', input.limit)
    for (const [categoryId, amount] of Object.entries(input.categories))
      await setCategoryPlan(db, categoryId, month, amount)
  })
}

/** Последний месяц раньше указанного, в котором что-то запланировано. */
export async function previousPlanMonth(db: FinanceDb, month: Month): Promise<Month | undefined> {
  const all = [
    ...(await db.months.toArray()), ...(await db.categoryPlans.toArray()),
  ]
  return all.map((x) => x.month).filter((m) => m < month).sort().pop()
}

/** Переносит план (не остатки) из прошлого месяца; заполненный месяц не трогает. */
export async function copyPlan(db: FinanceDb, from: Month, to: Month): Promise<void> {
  await db.transaction('rw', db.months, db.categoryPlans, async () => {
    const taken =
      (await db.months.get(to)) ||
      (await db.categoryPlans.where('month').equals(to).count())
    if (taken) throw new Error('В этом месяце уже есть план')
    const income = await db.months.get(from)
    if (income) await db.months.put({ ...income, month: to })
    for (const p of await db.categoryPlans.where('month').equals(from).toArray())
      await db.categoryPlans.put({ ...p, month: to })
  })
}

export async function saveCategory(db: FinanceDb, category: Category): Promise<void> {
  if (!category.name.trim()) throw new Error('Введите название категории')
  await db.categories.put({ ...category, name: category.name.trim() })
}

/** Что происходит с операциями и планами — см. removeCategory. */
export async function deleteCategory(db: FinanceDb, id: string): Promise<void> {
  await db.transaction('rw', db.categories, db.operations, db.categoryPlans, db.allocations,
    () => removeCategory((name) => db.table(name), id))
}

/**
 * Записывает разницу между настоящим остатком и тем, что получается по операциям.
 * На карте или в наличных это корректировка: ни доход, ни расход. Со spent уменьшение — забытая трата, она идёт в бюджет.
 * У долгов это просто новая сумма.
 * У инвестиций это корректировка вложенного, а с estimate — оценка, сколько они стоят сейчас: одна другую не меняет.
 */
export async function fixBalance(
  db: FinanceDb, accountId: string, actual: Record<Currency, number>,
  { estimate = false, spent = false, ...context }: { base: Currency; rates?: RateTable; estimate?: boolean; spent?: boolean },
): Promise<void> {
  await db.transaction('rw', db.accounts, db.operations, async () => {
    const account = await db.accounts.get(accountId)
    if (!account) throw new Error('Счёт не найден')
    const { operations } = await happened(db)
    const now = accountBalances([account], operations).get(accountId)!
    const correction = groupOf(account) === 'invest' && !estimate
    const own = correction ? paidBalances([account], operations).get(accountId)! : now
    for (const [currency, value] of Object.entries(actual)) {
      const amount = value - (own.get(currency) ?? 0)
      if (!amount) continue
      const common = { id: newId(), date: new Date().toLocaleDateString('sv-SE'), createdAt: Date.now() }
      await db.saveOperation(spent && amount < 0 && isMoney(account)
        ? buildOperation({
            ...common, kind: 'expense', note: 'Исправление остатка',
            leg: { accountId, currency, amount: -amount }, parts: [{ categoryId: '', amount: -amount }],
          }, { ...context, approx: false })
        : { ...common, kind: 'fix', note: '', legs: [{ accountId, currency, amount }], parts: [], rateApprox: false,
            ...(correction ? { correction } : {}) })
      // Оценка уже была: она остаётся, какой её ввели, и удаляется вместе с корректировкой.
      if (correction && now.get(currency) !== own.get(currency)) await db.saveOperation({
        ...common, id: feeId(common.id), feeOf: common.id, kind: 'fix', note: 'Стоимость осталась прежней',
        legs: [{ accountId, currency, amount: -amount }], parts: [], rateApprox: false,
      })
    }
  })
}

/** Сохраняет счёт и, если ввели другой остаток, записывает разницу: либо всё вместе, либо ничего. */
export async function updateAccount(
  db: FinanceDb, account: Account, actual: Record<Currency, number>,
  context: { base: Currency; rates?: RateTable; spent?: boolean },
): Promise<void> {
  await db.transaction('rw', db.accounts, db.operations, async () => {
    await saveAccount(db, account)
    await fixBalance(db, account.id, actual, context)
  })
}

/** Номер комиссии перевода: у перевода она одна. */
export const feeId = (transferId: string) => `${transferId}-fee`

/** Записывает операцию вместе с комиссией; без комиссии прежняя удаляется. */
export async function saveWithFee(db: FinanceDb, operation: Operation, fee?: Operation): Promise<void> {
  await db.transaction('rw', db.accounts, db.operations, async () => {
    await db.saveOperation(operation)
    if (fee) await db.saveOperation({ ...fee, id: feeId(operation.id), feeOf: operation.id })
    else await db.operations.delete(feeId(operation.id))
  })
}

export async function deleteOperation(db: FinanceDb, id: string): Promise<void> {
  await db.operations.bulkDelete([id, feeId(id)])
}

const REFRESH_AFTER_MS = 6 * 60 * 60 * 1000

/** Последняя загрузка, даже если её дата старее прежней (другой источник, выходные). */
export async function latestRates(db: FinanceDb): Promise<RateTable | undefined> {
  const saved = (await db.settings.get('latestRates'))?.value
  return saved ? (JSON.parse(saved) as RateTable) : undefined
}

/** Скачивает свежие курсы, если они старше шести часов (или force). */
export async function refreshRates(db: FinanceDb, force = false): Promise<void> {
  const fetchedAt = Number((await db.settings.get('ratesFetchedAt'))?.value ?? 0)
  const needed = [
    ...(await db.accounts.toArray()).flatMap((a) => a.currencies),
    (await db.settings.get('baseCurrency'))?.value ?? 'USD',
  ]
  const latest = await latestRates(db)
  const lacking = needed.some((c) => c !== 'USD' && !latest?.rates[c])
  if (!force && !lacking && Date.now() - fetchedAt < REFRESH_AFTER_MS) return
  const table = await fetchRates([...new Set(needed)])
  await db.transaction('rw', db.settings, async () => {
    await db.settings.put({ key: 'latestRates', value: JSON.stringify(table) })
    await db.settings.put({ key: 'ratesFetchedAt', value: String(Date.now()) })
  })
}

export async function saveGoal(db: FinanceDb, goal: Goal): Promise<void> {
  if (!goal.name.trim()) throw new Error('Введите название цели')
  if (!Number.isSafeInteger(goal.target) || goal.target <= 0) throw new Error('Сумма цели должна быть больше нуля')
  const sources = sourcesOf(goal)
  if ((sources.length ? sources : [goal]).some((s) => !Number.isSafeInteger(s.saved) || (s.saved < 0 && !s.part)))
    throw new Error('Неверная сумма')
  if (new Set(sources.map((s) => s.accountId)).size < sources.length) throw new Error('Один счёт выбран дважды')
  await db.goals.put({ ...goal, name: goal.name.trim() })
}

/** Как считать цель: по вложенному или по текущей стоимости инвестиций. */
export async function setGoalAhead(db: FinanceDb, id: string, ahead: boolean): Promise<void> {
  await db.goals.update(id, { ahead: ahead || undefined })
}

export async function deleteGoal(db: FinanceDb, id: string): Promise<void> {
  await db.goals.delete(id)
}
