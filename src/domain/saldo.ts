/** Перенос из Saldo: его CSV — бухгалтерские проводки, у каждой операции две строки или больше. */
import { groupOf, isMoney } from './accountGroups'
import { buildOperation, type DraftPart } from './entry'
import { accountBalances, validateOperation } from './ledger'
import { allocate, parseAmount } from './money'
import { convertWith } from './rates'
import type { Account, AccountGroup, Category, Currency, IsoDate, Operation, RateTable } from './types'

const COLUMNS = ['Transaction ID', 'Transaction Date', 'Description', 'Account', 'Account Type', 'Archived',
  'Journal Type', 'Amount', 'Currency', 'Notes'] as const

export interface SaldoRow {
  id: string
  /** Дата и время, как в файле. */
  at: string
  date: IsoDate
  account: string
  type: string
  archived: boolean
  currency: Currency
  /** Плюс — пришло на счёт (или потрачено по категории), минус — ушло. */
  amount: number
  note: string
}

/** Разбор CSV: в кавычках могут быть запятые, переносы строк и удвоенные кавычки. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [[]]
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',' || c === '\n') {
      rows.at(-1)!.push(cell)
      cell = ''
      if (c === '\n') rows.push([])
    } else if (c !== '\r') cell += c
  }
  rows.at(-1)!.push(cell)
  return rows.filter((r) => r.length > 1)
}

export function parseSaldo(source: string): SaldoRow[] {
  const [head = [], ...body] = parseCsv(source.replace(/^\uFEFF/, ''))
  const at = Object.fromEntries(COLUMNS.map((name) => [name, head.indexOf(name)])) as Record<(typeof COLUMNS)[number], number>
  if (Object.values(at).includes(-1)) throw new Error('Это не файл из Saldo')
  if (!body.length) throw new Error('В файле нет операций')
  return body.map((r, i) => {
    const get = (name: (typeof COLUMNS)[number]) => r[at[name]] ?? ''
    const currency = get('Currency')
    const amount = parseAmount(get('Amount'), currency)
    const date = get('Transaction Date').slice(0, 10)
    const side = get('Journal Type')
    if (amount === null || !currency || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (side !== 'DEBIT' && side !== 'CREDIT'))
      throw new Error(`Не удалось прочитать строку ${i + 2}`)
    const isCorrection = get('Account') === CORRECTION || CORRECTION_NOTES.includes(get('Notes'))
    return {
      id: get('Transaction ID'), at: get('Transaction Date'), date,
      account: get('Account'), type: get('Account Type'), archived: get('Archived') === '1', currency,
      amount: side === 'DEBIT' ? amount : -amount || 0,
      note: isCorrection ? '' : [get('Description'), get('Notes')].filter(Boolean).join('. '),
    }
  })
}

const CORRECTION = 'Balance correction'
const CORRECTION_NOTES = ['Balance correction', 'Коррекція балансу', 'Корекція балансу', 'Коррекция баланса']

/** Названия и значки обычных категорий Saldo; свои категории переносятся как есть. */
const CATEGORIES: Record<string, [name: string, icon: string]> = {
  Groceries: ['Продукты', 'cart'], Rent: ['Аренда', 'home'], Home: ['Дом', 'repair'], Transport: ['Транспорт', 'car'],
  Health: ['Здоровье', 'health'], Tax: ['Налоги', 'tax'], Travel: ['Путешествия', 'plane'], Bills: ['Счета и платежи', 'doc'],
  Clothing: ['Одежда', 'shirt'], 'Eating out': ['Кафе и рестораны', 'food'], Digital: ['Цифровые покупки', 'phone'],
  Electronics: ['Электроника', 'chip'], 'Family care': ['Семья', 'family'], Gifts: ['Подарки', 'gift'],
  'Other expense': ['Прочие расходы', 'box'], Salary: ['Зарплата', 'wallet'], 'Other income': ['Прочий доход', 'coins'],
  Sale: ['Продажа', 'coins'], [CORRECTION]: ['Корректировка баланса', 'percent'],
}
const UNCATEGORISED = /^uncategori[sz]ed/i

const GROUPS: Record<string, AccountGroup> = { BANK_ACCOUNTS: 'bank', CASH: 'cash', LIABILITIES: 'debt' }
/** Квартиру и машину узнаём по типу или названию; вид потом можно поменять, при следующем переносе он сохранится. */
const PROPERTY = /real_?estate|property|vehicle|квартир|недвиж|нерухом|гараж|автомоб|машин|apartment/i
const groupFrom = ({ type, account }: SaldoRow): AccountGroup =>
  GROUPS[type] ?? (PROPERTY.test(`${type} ${account}`) ? 'property' : 'invest')
const isAccount = (row: SaldoRow) => !['INCOME', 'EXPENSES', 'EQUITY'].includes(row.type)

/** Постоянный номер по названию: при повторном переносе счёт остаётся тем же. */
function idOf(...names: string[]): string {
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(names.join('|')))
    hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn
  return `saldo-${hash.toString(16)}`
}

/** Счёт пришёл из Saldo: значит, перенос уже был. */
export const isFromSaldo = (account: Account) => account.id.startsWith('saldo-')

/** Категория «Возврат» из первого варианта переноса больше не нужна. */
export const OLD_CATEGORY = idOf('income', 'Refund')

export interface SaldoContext {
  base: Currency
  /** Курсы на дату; approx — взяты текущие. */
  ratesFor: (date: IsoDate) => { rates?: RateTable; approx: boolean }
  /** Что уже есть в приложении: названия, виды и порядок знакомых счетов и категорий сохраняются. */
  accounts: Account[]
  categories: Category[]
}

export interface SaldoData {
  accounts: Account[]
  /** Только новые категории. */
  categories: Category[]
  operations: Operation[]
}

export function convertSaldo(all: SaldoRow[], { base, ratesFor, ...known }: SaldoContext): SaldoData {
  const rows = all.filter((r) => r.amount !== 0)

  // Счета. Валюты — по числу операций: первая подставляется в новую операцию.
  const byAccount = new Map<string, SaldoRow[]>()
  const accountId = (r: SaldoRow) => idOf(r.type, r.account)
  for (const r of rows) if (isAccount(r)) byAccount.set(accountId(r), [...(byAccount.get(accountId(r)) ?? []), r])
  let order = Math.max(-1, ...known.accounts.map((a) => a.order))
  const accounts = [...byAccount].map(([id, own]): Account => {
    const before = known.accounts.find((a) => a.id === id)
    const count = new Map<Currency, number>()
    for (const r of own) count.set(r.currency, (count.get(r.currency) ?? 0) + 1)
    return {
      id, name: before?.name ?? own[0].account,
      currencies: [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c),
      opening: {}, order: before?.order ?? ++order, archived: own[0].archived,
      openingDate: own.reduce((min, r) => (r.date < min ? r.date : min), own[0].date),
      group: before ? groupOf(before) : groupFrom(own[0]),
      ...(before?.credit ? { credit: true } : {}),
      ...(before?.tax ? { tax: before.tax } : {}),
      ...(before?.inBalance !== undefined ? { inBalance: before.inBalance } : {}),
    }
  })
  const accountOf = new Map(accounts.map((a) => [a.id, a]))

  const created: Category[] = []
  let position = Math.max(-1, ...known.categories.map((c) => c.order))
  const categoryId = (source: string, kind: Category['kind']): string => {
    if (UNCATEGORISED.test(source)) return ''
    const id = idOf(kind, source)
    const [name, icon] = CATEGORIES[source] ?? [source]
    const all = [...known.categories, ...created]
    const found = all.find((c) => c.id === id)
      ?? all.find((c) => c.kind === kind && c.name.toLowerCase() === name.toLowerCase())
    if (found) return found.id
    created.push({ id, name, kind, order: ++position, ...(icon ? { icon } : {}) })
    return id
  }

  const groups = new Map<string, SaldoRow[]>()
  for (const r of rows) {
    const list = groups.get(r.id)
    if (list) list.push(r)
    else groups.set(r.id, [r])
  }

  const operations: Operation[] = []
  for (const [id, list] of groups) {
    const fail = (why: string) => new Error(`Операция ${list[0].date.split('-').reverse().join('.')}: ${why}`)
    // Главная строка — счёт, против которого стоят все остальные: с него ушло или на него пришло.
    const main = [...list].sort((a, b) => a.amount - b.amount).find((r) =>
      isAccount(r) && list.every((o) => o === r || o.amount < 0 !== r.amount < 0))
    if (!main || list.length < 2) throw fail('непонятная запись')
    const others = list.filter((r) => r !== main)
    const account = accountOf.get(accountId(main))!

    // Остаток при создании счёта и поправка в тот же день — это начальный остаток, а не доход.
    if (others.every((o) => o.type === 'EQUITY' || (o.account === CORRECTION && main.date === account.openingDate))) {
      account.opening[main.currency] = (account.opening[main.currency] ?? 0) + main.amount
      continue
    }

    const { rates, approx } = ratesFor(main.date)
    // Сколько каждая строка стоит в валюте счёта: чужие валюты делят то, что осталось.
    const shares = others.map((o) => (o.currency === main.currency ? Math.abs(o.amount) : 0))
    const foreign = others.flatMap((o, i) => (o.currency === main.currency ? [] : [i]))
    const rest = Math.abs(main.amount) - shares.reduce((sum, s) => sum + s, 0)
    if (foreign.length ? rest <= 0 : rest !== 0) throw fail('суммы не сходятся')
    if (foreign.length) {
      const single = new Set(foreign.map((i) => others[i].currency)).size === 1
      const weights = foreign.map((i) => {
        const amount = Math.abs(others[i].amount)
        const weight = single ? amount : convertWith(rates, amount, others[i].currency, main.currency)
        if (!weight) throw fail(`нет курса ${others[i].currency}`)
        return weight
      })
      allocate(rest, weights).forEach((share, k) => { shares[foreign[k]] = share })
    }

    const out = main.amount < 0
    const made: Operation[] = []
    const common = () => ({
      id: `saldo-${id}${made.length ? `-${made.length + 1}` : ''}`, date: main.date,
      createdAt: (Date.parse(`${main.at}Z`) || 0) + made.length,
    })
    const build = (draft: Parameters<typeof buildOperation>[0]) => {
      try {
        made.push(buildOperation(draft, { base, rates, approx }))
      } catch (e) {
        throw fail((e as Error).message)
      }
    }

    // Поправка у инвестиций и долгов — просто новая сумма; у денег — доход или расход, как в Saldo.
    const isFix = (o: SaldoRow) => o.account === CORRECTION && !isMoney(account)
    const fixed = others.reduce((sum, o, i) => sum + (isFix(o) ? shares[i] : 0), 0)
    if (fixed) made.push({
      ...common(), kind: 'fix', note: '', parts: [], rateApprox: false,
      legs: [{ accountId: account.id, currency: main.currency, amount: out ? -fixed : fixed }],
    })

    for (const kind of ['expense', 'income'] as const) {
      const split = others.flatMap((o, i) =>
        (o.type === (kind === 'expense' ? 'EXPENSES' : 'INCOME') && !isFix(o) ? [{ row: o, share: shares[i] }] : []))
      if (!split.length) continue
      if (kind === 'income' && out) throw fail('доход со знаком минус')
      const amount = split.reduce((sum, s) => sum + s.share, 0)
      const currencies = new Set(split.map((s) => s.row.currency))
      const [paid] = currencies
      // Всё в одной чужой валюте — это сумма чека; иначе чужая валюта записана у отдельных частей.
      const original = currencies.size === 1 && paid !== main.currency
        ? { currency: paid, amount: split.reduce((sum, s) => sum + Math.abs(s.row.amount), 0) } : undefined
      build({
        ...common(), kind, refund: kind === 'expense' && !out, original,
        note: [...new Set(list.map((r) => r.note).filter(Boolean))].join('. '),
        leg: { accountId: account.id, currency: main.currency, amount },
        parts: split.map(({ row, share }): DraftPart => ({
          categoryId: categoryId(row.account, kind),
          amount: original ? Math.abs(row.amount) : share,
          ...(!original && row.currency !== main.currency
            ? { entered: { currency: row.currency, amount: Math.abs(row.amount) } } : {}),
        })),
      })
    }
    others.forEach((o, i) => {
      if (!isAccount(o)) return
      const here = { accountId: account.id, currency: main.currency, amount: shares[i] }
      const there = { accountId: accountId(o), currency: o.currency, amount: Math.abs(o.amount) }
      if (here.accountId === there.accountId && here.currency === there.currency) return
      build({ ...common(), kind: 'transfer', note: main.note, ...(out ? { from: here, to: there } : { from: there, to: here }) })
    })
    operations.push(...made)
  }

  for (const op of operations) {
    const [error] = validateOperation(op, accounts)
    if (error) throw new Error(`Операция ${op.date}: ${error.toLowerCase()}`)
  }
  // Главная проверка: остаток каждого счёта в каждой валюте — ровно тот, что в файле.
  const balances = accountBalances(accounts, operations)
  for (const [id, own] of byAccount)
    for (const currency of new Set(own.map((r) => r.currency))) {
      const expected = own.reduce((sum, r) => sum + (r.currency === currency ? r.amount : 0), 0)
      if (balances.get(id)!.get(currency) !== expected)
        throw new Error(`Остаток счёта «${own[0].account}» в ${currency} не сошёлся с файлом`)
    }
  return { accounts, categories: created, operations }
}
