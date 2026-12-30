import { groupOf, mayGoNegative } from './accountGroups'
import { convertAmount } from './money'
import { inPeriod } from './period'
import type { Account, Currency, Month, Operation, RateTable } from './types'

/** Возврат: расход, по которому деньги пришли обратно. */
export const isRefund = (op: Operation) => op.kind === 'expense' && op.legs[0].amount > 0

/** Возвращает список проблем; пустой список — операцию можно сохранять. */
export function validateOperation(op: Operation, accounts: Account[]): string[] {
  const errors: string[] = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(op.date)) errors.push('Неверная дата')

  for (const leg of op.legs) {
    const account = accounts.find((a) => a.id === leg.accountId)
    if (!account) errors.push('Счёт не найден')
    else if (!account.currencies.includes(leg.currency))
      errors.push(`На счёте «${account.name}» нет валюты ${leg.currency}`)
    if (!Number.isSafeInteger(leg.amount) || leg.amount === 0) errors.push('Неверная сумма')
  }

  if (op.kind === 'transfer') {
    const [a, b] = op.legs
    if (op.legs.length !== 2 || !(a.amount < 0 && b.amount > 0))
      errors.push('В переводе нужны списание и зачисление')
    else if (a.accountId === b.accountId && a.currency === b.currency)
      errors.push('Нельзя перевести в тот же остаток')
    if (op.parts.length) errors.push('Перевод не делится на категории')
    return errors
  }

  const [leg] = op.legs
  if (op.legs.length !== 1) return [...errors, 'Нужно одно движение по счёту']
  if (op.kind === 'fix') return op.parts.length ? [...errors, 'Исправление не делится на категории'] : errors
  if (op.kind === 'income' && leg.amount < 0) errors.push('Неверный знак суммы')
  const sign = isRefund(op) ? -1 : 1
  if (!op.parts.length) errors.push('Нет ни одной части операции')
  if (op.parts.some((p) => !Number.isSafeInteger(p.amount) || p.amount * sign <= 0))
    errors.push('Суммы частей должны быть больше нуля')
  if (op.parts.some((p) => !Number.isSafeInteger(p.baseAmount) || p.baseAmount * sign < 0))
    errors.push('Неверная сумма в основной валюте')
  if (op.parts.reduce((sum, p) => sum + p.amount, 0) !== Math.abs(leg.amount) * sign)
    errors.push('Сумма частей не равна итогу')
  return errors
}

export type Balances = Map<string, Map<Currency, number>>

export function accountBalances(accounts: Account[], operations: Operation[]): Balances {
  const result: Balances = new Map(
    accounts.map((a) => [a.id, new Map(a.currencies.map((c) => [c, a.opening[c] ?? 0]))]),
  )
  for (const op of operations)
    for (const leg of op.legs) {
      const byCurrency = result.get(leg.accountId)
      byCurrency?.set(leg.currency, (byCurrency.get(leg.currency) ?? 0) + leg.amount)
    }
  return result
}

/**
 * Хватает ли денег на списание. null — хватает, счёту можно в минус или операция остаток не уменьшает;
 * иначе сколько доступно сейчас и сколько станет. id — правимая операция: её прежнее списание с комиссией возвращается.
 */
export function shortage(
  account: Account, operations: Operation[], debit: { currency: Currency; amount: number }, id?: string,
): { available: number; after: number } | null {
  if (mayGoNegative(account)) return null
  const balance = (list: Operation[]) => accountBalances([account], list).get(account.id)!.get(debit.currency) ?? 0
  const available = balance(operations.filter((o) => !id || (o.id !== id && o.feeOf !== id)))
  const after = available - debit.amount
  return after < 0 && after < balance(operations) ? { available, after } : null
}

/**
 * Оценка: сколько имущество или инвестиции стоят сейчас. Денег на счёте от неё не прибавилось, она видна только
 * в капитале. Поправки инвестиций из Saldo — корректировки, как и у обычных счетов.
 */
export function isEstimate(op: Operation, account?: Account): boolean {
  if (op.kind !== 'fix' || !account) return false
  const group = groupOf(account)
  return group === 'property' || (group === 'invest' && !op.correction && !op.id.startsWith('saldo-'))
}

/** Остатки без оценок: начальная сумма, операции и корректировки. */
export function paidBalances(accounts: Account[], operations: Operation[]): Balances {
  const byId = new Map(accounts.filter((a) => !a.archived).map((a) => [a.id, a]))
  return accountBalances(accounts, operations.filter((o) => !isEstimate(o, byId.get(o.legs[0].accountId))))
}

/**
 * Основные суммы счетов: инвестиции — сколько вложено, остальное — сколько есть. Вывели вместе с прибылью
 * больше, чем вложили, — вложенного не осталось, а не стало меньше нуля.
 */
export function mainBalances(accounts: Account[], operations: Operation[]): Balances {
  const result = accountBalances(accounts, operations)
  const paid = paidBalances(accounts, operations)
  for (const a of accounts) {
    if (groupOf(a) !== 'invest') continue
    const now = result.get(a.id)!
    result.set(a.id, new Map([...paid.get(a.id)!].map(([c, amount]) =>
      [c, amount < 0 ? Math.min(0, now.get(c)!) : amount])))
  }
  return result
}

/** Операции имущества: движения по его счёту и всё, что к нему относится; комиссии — после linkFees. */
export function propertyOperations(accountId: string, operations: Operation[]): Operation[] {
  return operations.filter((o) => o.property === accountId || o.legs.some((l) => l.accountId === accountId))
}

/** Во сколько обошлось имущество и что принесло, в основной валюте; null — нет курса. */
export function propertyTotals(account: Account, operations: Operation[], base: Currency, rates?: RateTable) {
  const put = new Map<Currency, number>(Object.entries(account.opening))
  const back = new Map<Currency, number>()
  let expenses = 0
  let income = 0
  for (const op of propertyOperations(account.id, operations)) {
    const legs = op.legs.filter((l) => l.accountId === account.id)
    if (op.kind === 'transfer' && legs.length === 1) {
      const [{ currency, amount }] = legs
      const side = amount > 0 ? put : back
      side.set(currency, (side.get(currency) ?? 0) + Math.abs(amount))
    }
    // Расход с самого счёта — убыток при продаже: он уже виден в том, что вернулось меньше.
    if (legs.length) continue
    const sum = op.parts.reduce((all, p) => all + p.baseAmount, 0)
    if (op.kind === 'expense') expenses += sum
    if (op.kind === 'income') income += sum
  }
  const paid = totalBalance(new Map([['', put]]), base, rates)
  const returned = totalBalance(new Map([['', back]]), base, rates)
  if (paid.missing.length || returned.missing.length) return null
  const left = accountBalances([account], operations).get(account.id)!
  const sold = back.size > 0 && [...left.values()].every((amount) => amount === 0)
  const spent = paid.total + expenses
  const received = returned.total + income
  return { put: paid.total, expenses, spent, received, sold, result: received - spent }
}

/** Удержанная комиссия: в одной валюте пришло меньше, чем ушло. При обмене её не отличить от курса. */
export const withheldFee = (sent: { currency: Currency; amount: number | null }, got: { currency: Currency; amount: number | null }): number =>
  sent.currency === got.currency && sent.amount && got.amount && got.amount > 0 && got.amount < sent.amount ? sent.amount - got.amount : 0

/** Комиссия за перевод на имущество или с него относится к нему сама, без пометки. */
export function linkFees(operations: Operation[], accounts: Account[]): Operation[] {
  const property = new Set(accounts.filter((a) => groupOf(a) === 'property').map((a) => a.id))
  if (!property.size || !operations.some((o) => o.feeOf)) return operations
  const parents = new Map(operations.filter((o) => o.kind === 'transfer').map((o) => [o.id, o]))
  return operations.map((o) => {
    const owner = o.feeOf && !o.property && parents.get(o.feeOf)?.legs.find((l) => property.has(l.accountId))?.accountId
    return owner ? { ...o, property: owner } : o
  })
}

/** Прибыль и то, что останется после налога с неё; с убытка налога нет. */
export function profitOf(value: number, invested: number, tax = 0) {
  const profit = value - invested
  return { profit, afterTax: value - Math.round((Math.max(0, profit) * tax) / 100) }
}

/**
 * Что было бы на счетах, если вывести инвестиции сейчас: по последней стоимости и за вычетом налога с прибыли.
 * growth — во сколько раз при этом меняется вложенное; в нём только инвестиции, у которых стоимость другая.
 */
export function potentialBalances(accounts: Account[], operations: Operation[], base: Currency, rates?: RateTable) {
  const paidSums = paidBalances(accounts, operations)
  const balances = new Map(paidSums)
  const worth = accountBalances(accounts, operations)
  const growth = new Map<string, number>()
  for (const a of accounts) {
    if (a.archived || groupOf(a) !== 'invest') continue
    const now = worth.get(a.id)!
    const paid = balances.get(a.id)!
    if ([...now].every(([c, amount]) => amount === (paid.get(c) ?? 0))) continue
    const value = totalBalance(new Map([[a.id, now]]), base, rates)
    const put = totalBalance(new Map([[a.id, paid]]), base, rates)
    const known = !value.missing.length && !put.missing.length
    const after = known ? profitOf(value.total, put.total, a.tax).afterTax : value.total
    // Налог считается в основной валюте, как на странице счёта.
    balances.set(a.id, new Map([...now, [base, (now.get(base) ?? 0) + after - value.total]]))
    growth.set(a.id, known && put.total > 0 ? Math.max(0, after / put.total) : 1)
  }
  return { balances, growth, paid: paidSums }
}

/** Общий баланс в основной валюте. Валюты без курса перечисляются в missing. */
export function totalBalance(balances: Balances, baseCurrency: Currency, table?: RateTable) {
  let total = 0
  const missing = new Set<Currency>()
  const rate = (c: Currency) => (c === table?.base ? 1 : table?.rates[c])
  for (const byCurrency of balances.values())
    for (const [currency, amount] of byCurrency) {
      if (currency === baseCurrency) total += amount
      else if (amount !== 0) {
        const from = rate(currency)
        const to = rate(baseCurrency)
        if (from && to) total += convertAmount(amount, currency, baseCurrency, from, to)
        else missing.add(currency)
      }
    }
  return { total, missing: [...missing] }
}

/** Бюджет, куда попадает всё, что не привязано к другому: расходов вне бюджетов не бывает. */
export const REST_BUDGET_ID = 'budget-rest'

/** Выбранный вручную бюджет траты, иначе бюджет категории, иначе «Остальное». */
export const budgetOfPart = (partBudgetId: string | undefined, categoryBudgetId: string | undefined): string =>
  partBudgetId || categoryBudgetId || REST_BUDGET_ID

/** Доходы и расходы месяца в основной валюте; переводы не считаются. */
export function monthTotals(month: Month, operations: Operation[]) {
  const totals = { income: 0, expense: 0 }
  for (const op of operations) {
    if ((op.kind !== 'income' && op.kind !== 'expense') || op.date.slice(0, 7) !== month) continue
    for (const part of op.parts) totals[op.kind] += part.baseAmount
  }
  return totals
}

export interface Flow { income: number; expense: number }

/** То же по всем месяцам сразу, за один проход; месяцев без доходов и расходов в ответе нет. */
export function totalsByMonth(operations: Operation[]): Map<Month, Flow> {
  const result = new Map<Month, Flow>()
  for (const op of operations) {
    if (op.kind !== 'income' && op.kind !== 'expense') continue
    const month = op.date.slice(0, 7)
    const totals = result.get(month) ?? { income: 0, expense: 0 }
    for (const part of op.parts) totals[op.kind] += part.baseAmount
    result.set(month, totals)
  }
  return result
}

/** Сколько на одном счёте в основной валюте. native — курса единственной валюты нет, показать можно только в ней. */
export function accountTotal(own: Map<Currency, number>, baseCurrency: Currency, table?: RateTable) {
  const { total, missing } = totalBalance(new Map([['', own]]), baseCurrency, table)
  const native = missing.length > 0 && own.size === 1
  return native
    ? { amount: own.get(missing[0])!, currency: missing[0], missing, native }
    : { amount: total, currency: baseCurrency, missing, native }
}

/** Самые крупные категории расходов (или доходов) периода, см. inPeriod; всё, что не вошло в limit, — в rest. */
export function topCategories(period: string, operations: Operation[], limit = 4, kind: 'expense' | 'income' = 'expense') {
  const sums = new Map<string, number>()
  for (const op of operations) {
    if (op.kind !== kind || !inPeriod(op.date, period)) continue
    for (const part of op.parts) sums.set(part.categoryId, (sums.get(part.categoryId) ?? 0) + part.baseAmount)
  }
  const sorted = [...sums].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount)
  return { top: sorted.slice(0, limit), rest: sorted.slice(limit).reduce((sum, c) => sum + c.amount, 0) }
}
