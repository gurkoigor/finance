import 'fake-indexeddb/auto'
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, vi } from 'vitest'
import { db } from '../../src/db/db'
import type { Account, AccountGroup, Goal, Operation } from '../../src/domain/types'
import { App } from '../../src/ui/App'

/**
 * Приложение целиком на пустой базе в памяти: тесты нажимают на то же, что и человек,
 * и смотрят на экран и на то, что записалось.
 */
export const TODAY = '2026-12-15'

// С запасом: сервер, где тесты идут перед публикацией, медленнее домашнего компьютера.
configure({ asyncUtilTimeout: 5000 })
vi.setConfig({ testTimeout: 30_000 })

/** Один доллар — 0,5 евро: суммы в проверках легко посчитать в уме. */
const RATES = { date: TODAY, base: 'USD', source: 'frankfurter', rates: { USD: 1, EUR: 0.5 } }

export async function prepare() {
  // Подменяется только дата: таймеры нужны базе и самому экрану.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T12:00:00`) })
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('В тестах сети нет'))))
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })))
  vi.stubGlobal('confirm', vi.fn(() => true))
  localStorage.clear()
  await db.delete()
  await db.open()
  await db.settings.bulkPut([
    { key: 'latestRates', value: JSON.stringify(RATES) }, { key: 'ratesFetchedAt', value: String(Date.now()) },
  ])
}

export function finish() {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
}

let order = 0
/** Счёт с остатками в минимальных единицах: { USD: 100000 } — тысяча долларов. */
export const account = (id: string, name: string, opening: Record<string, number>, group: AccountGroup = 'bank'): Account =>
  ({ id, name, opening, group, currencies: Object.keys(opening), order: order++, archived: false, openingDate: '2026-01-01' })

export const spent = (id: string, accountId: string, amount: number, date = TODAY, categoryId = 'category-0'): Operation => ({
  id, kind: 'expense', date, note: '', createdAt: 1, rateApprox: false,
  legs: [{ accountId, currency: 'USD', amount: -amount }], parts: [{ categoryId, amount, baseAmount: amount }],
})

export const moved = (id: string, from: string, to: string, amount: number, date = TODAY): Operation => ({
  id, kind: 'transfer', date, note: '', createdAt: 1, rateApprox: false, parts: [],
  legs: [{ accountId: from, currency: 'USD', amount: -amount }, { accountId: to, currency: 'USD', amount }],
})

/** Записывает данные и открывает раздел: home, operations, accounts. */
export async function open(page: string, data: { accounts?: Account[]; operations?: Operation[]; goals?: Goal[] } = {}) {
  await db.accounts.bulkPut(data.accounts ?? [])
  for (const o of data.operations ?? []) await db.saveOperation(o)
  await db.goals.bulkPut(data.goals ?? [])
  history.replaceState(null, '', `#${page}`)
  render(<App />)
  await screen.findByRole('navigation')
}

/** Неразрывные пробелы в суммах — как обычные, чтобы писать в проверках «1 000 $». */
export const textOf = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

export const find = (selector: string) => {
  const el = document.querySelector(selector)
  if (!el) throw new Error(`На экране нет ${selector}`)
  return el
}

/** Ждёт, пока на экране не появится текст: база отвечает не сразу. */
export const sees = (selector: string, text: string | RegExp) =>
  waitFor(() => (typeof text === 'string' ? expect(textOf(find(selector))).toContain(text) : expect(textOf(find(selector))).toMatch(text)))

export const balance = (text: string) => waitFor(() => expect(textOf(find('.hero .total'))).toBe(text))

type Name = string | RegExp
export const button = (name: Name, inside = 'body') => within(find(inside) as HTMLElement).getByRole('button', { name })
export const press = async (name: Name, inside = 'body') => {
  await waitFor(() => button(name, inside))
  fireEvent.click(button(name, inside))
}

/** Поле, список или переключатель по подписи внутри открытой формы. */
export const field = (label: Name) => within(find('.entry') as HTMLElement).getByLabelText<HTMLInputElement>(label)
export const fill = (label: Name, value: string) => fireEvent.change(field(label), { target: { value } })

/** Набирает сумму на клавиатуре приложения и принимает её. */
export function typeSum(keys: string, inside = '.entry') {
  const pad = [...document.querySelectorAll(`${inside} .keypad`)].at(-1)!
  const key = (text: string) => [...pad.querySelectorAll('button')].find((b) => b.textContent === text)!
  for (const k of keys) fireEvent.click(key(k))
  fireEvent.click(pad.querySelector('.accept')!)
}

/** Тест быстрее человека: пока форма догружает цели, она просит повторить. */
export const save = async () => {
  await press('Сохранить', '.entry')
  await waitFor(() => {
    const busy = /^Загружаю/.test(textOf(document.querySelector('.entry [role="alert"]')))
    if (busy) fireEvent.click(button('Сохранить', '.entry'))
    expect(busy).toBe(false)
  })
}
/** Форма закрылась: значит, всё записалось. */
export const closed = () => waitFor(() => expect(document.querySelector('.entry')).toBeNull())
export const saveAndClose = async () => {
  await save()
  await closed()
}
/** Форма осталась открытой и объяснила почему. */
export const refuses = (text: string) => waitFor(() => expect(textOf(screen.getByRole('alert'))).toContain(text))

export { db }
