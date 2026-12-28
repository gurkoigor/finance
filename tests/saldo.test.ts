import { describe, expect, it } from 'vitest'
import { convertSaldo, parseSaldo } from '../src/domain/saldo'
import { accountBalances } from '../src/domain/ledger'

const HEAD = '"Transaction ID","Transaction Date","Description","Parent account","Account","Account Type","Archived","Journal Type","Amount","Currency","Tags","Accrual Month","Notes"'
const row = (id: number, date: string, account: string, type: string, side: string, amount: string, currency = 'USD', note = '') =>
  `"${id}","${date}T10:00:00.000","","","${account}","${type}","0","${side}","${amount}","${currency}","","${date}","${note}"`
const BANK = 'BANK_ACCOUNTS'
const file = (...rows: string[]) => [HEAD,
  row(1, '2026-01-01', 'Bank', BANK, 'DEBIT', '1000.00'), row(1, '2026-01-01', 'Initial balance', 'EQUITY', 'CREDIT', '1000.00'), ...rows].join('\n')
const rates = { date: '', base: 'USD', source: 'frankfurter' as const, rates: { PLN: 4, EUR: 0.8 } }
const run = (...rows: string[]) =>
  convertSaldo(parseSaldo(file(...rows)), { base: 'USD', accounts: [], categories: [], ratesFor: () => ({ rates, approx: false }) })

describe('перенос из Saldo', () => {
  it('начальный остаток — не доход, поправка в день создания тоже', () => {
    const { accounts, operations } = run(
      row(2, '2026-01-01', 'Bank', BANK, 'DEBIT', '50.00'), row(2, '2026-01-01', 'Balance correction', 'INCOME', 'CREDIT', '50.00'))
    expect(accounts[0].opening).toEqual({ USD: 105000 })
    expect(operations).toEqual([])
  })
  it('разбивка: чужая валюта получает то, что осталось от суммы', () => {
    const { operations: [op], categories } = run(
      row(2, '2026-01-02', 'Bank', BANK, 'CREDIT', '300.00'),
      row(2, '2026-01-02', 'Uncategorised expense', 'EXPENSES', 'DEBIT', '40.50'),
      row(2, '2026-01-02', 'Groceries', 'EXPENSES', 'DEBIT', '900.00', 'PLN'))
    expect(op).toMatchObject({ kind: 'expense', legs: [{ currency: 'USD', amount: -30000 }] })
    expect(op.parts).toMatchObject([{ categoryId: '', amount: 4050 },
      { categoryId: categories[0].id, amount: 25950, entered: { currency: 'PLN', amount: 90000 } }])
    expect(categories[0].name).toBe('Продукты')
  })
  it('трата вместе с переводом становится двумя операциями', () => {
    const { operations, accounts } = run(
      row(2, '2026-01-02', 'Bank', BANK, 'CREDIT', '200.00'),
      row(2, '2026-01-02', 'Rent', 'EXPENSES', 'DEBIT', '180.00'),
      row(2, '2026-01-02', 'Cash', 'CASH', 'DEBIT', '16.00', 'EUR'))
    expect(operations.map((o) => o.kind)).toEqual(['expense', 'transfer'])
    expect(operations[1].legs.map((l) => l.amount)).toEqual([-2000, 1600])
    expect(new Set(operations.map((o) => o.id)).size).toBe(2)
    expect([...accountBalances(accounts, operations).values()].map((m) => Object.fromEntries(m))).toEqual([{ USD: 80000 }, { EUR: 1600 }])
  })
  it('возврат расхода и зарплата в другой валюте', () => {
    const { operations: [back, pay], categories } = run(
      row(2, '2026-01-02', 'Bank', BANK, 'DEBIT', '600.00', 'PLN'), row(2, '2026-01-02', 'Tax', 'EXPENSES', 'CREDIT', '600.00', 'PLN'),
      row(3, '2026-01-03', 'Bank', BANK, 'DEBIT', '40.00', 'PLN', 'a, ""b""'), row(3, '2026-01-03', 'Salary', 'INCOME', 'CREDIT', '40.00', 'PLN'))
    expect(back).toMatchObject({ kind: 'expense', legs: [{ amount: 60000 }], parts: [{ amount: -60000, baseAmount: -15000 }] })
    expect(pay).toMatchObject({ note: 'a, "b"', parts: [{ baseAmount: 1000 }] })
    expect(categories.map((c) => c.name)).toEqual(['Налоги', 'Зарплата'])
  })
  it('повторный перенос узнаёт счета и категории, брокер — инвестиции', () => {
    const rows = [row(2, '2026-01-02', 'Bank', BANK, 'CREDIT', '100.00'), row(2, '2026-01-02', 'Broker', 'OTHER_ASSETS', 'DEBIT', '100.00'),
      row(3, '2026-01-03', 'Bank', BANK, 'CREDIT', '5.00'), row(3, '2026-01-03', 'Groceries', 'EXPENSES', 'DEBIT', '5.00')]
    const first = run(...rows)
    expect(first.accounts[1].group).toBe('invest')
    const accounts = first.accounts.map((a) => ({ ...a, name: `${a.name} мой`, order: a.order + 5 }))
    const again = convertSaldo(parseSaldo(file(...rows)), { base: 'USD', accounts, categories: first.categories, ratesFor: () => ({ rates, approx: false }) })
    expect(again.accounts).toEqual(accounts)
    expect(again.categories).toEqual([])
    expect(again.operations).toEqual(first.operations)
  })
  it('квартира и машина — имущество, выбранный вид при повторе сохраняется', () => {
    const add = (id: number, name: string, type: string) => [
      row(id, '2026-01-02', name, type, 'DEBIT', '5.00'), row(id, '2026-01-02', 'Initial balance', 'EQUITY', 'CREDIT', '5.00')]
    const rows = [...add(2, 'Квартира', 'OTHER_ASSETS'), ...add(3, 'Skoda', 'VEHICLES'), ...add(4, 'Broker', 'OTHER_ASSETS'), ...add(5, 'Квартира 2', BANK)]
    const { accounts } = run(...rows)
    expect(accounts.map((a) => a.group)).toEqual(['bank', 'property', 'property', 'invest', 'bank'])
    const again = convertSaldo(parseSaldo(file(...rows)), {
      base: 'USD', categories: [], ratesFor: () => ({ rates, approx: false }),
      accounts: accounts.map((a) => (a.name === 'Broker' ? { ...a, group: 'property' as const } : a)),
    })
    expect(again.accounts[3].group).toBe('property')
  })
  it('поправка: у денег — как в Saldo, у инвестиций — новая сумма', () => {
    const { operations, categories } = run(
      row(2, '2026-01-02', 'Bank', BANK, 'CREDIT', '70.00'), row(2, '2026-01-02', 'Balance correction', 'EXPENSES', 'DEBIT', '70.00'))
    expect(operations).toMatchObject([{ kind: 'expense', legs: [{ amount: -7000 }] }])
    expect(categories.map((c) => c.name)).toEqual(['Корректировка баланса'])
    const broker = run(
      row(2, '2026-01-02', 'Bank', BANK, 'CREDIT', '70.00'), row(2, '2026-01-02', 'Broker', 'OTHER_ASSETS', 'DEBIT', '70.00'),
      row(3, '2026-01-03', 'Broker', 'OTHER_ASSETS', 'DEBIT', '5.00'), row(3, '2026-01-03', 'Balance correction', 'INCOME', 'CREDIT', '5.00'))
    expect(broker.operations[1]).toMatchObject({ kind: 'fix', legs: [{ amount: 500 }], parts: [] })
  })
  it('чужой файл не принимается', () => {
    expect(() => parseSaldo('a,b\n1,2')).toThrow('не файл из Saldo')
  })
})
