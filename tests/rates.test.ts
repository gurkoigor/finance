import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { deleteAccount, latestRates, newId, refreshRates, saveAccount, setBaseCurrency, setManualRate } from '../src/db/actions'
import { FinanceDb } from '../src/db/db'
import { effectiveRates, fetchRates } from '../src/domain/rates'
import type { Account } from '../src/domain/types'

const json = (body: unknown) => new Response(JSON.stringify(body))
const main = [{ date: '2026-12-25', quote: 'UAH', rate: 45 }]
const backup = { date: '2026-12-26', usd: { uah: 44, btc: 0.00001, bad: 0 } }

const fake = (frankfurterDown = false) =>
  vi.fn(async (url: string | URL | Request) => {
    if (String(url).includes('frankfurter')) {
      if (frankfurterDown) throw new Error('offline')
      return json(main)
    }
    return json(backup)
  })

afterEach(() => vi.restoreAllMocks())

describe('курсы', () => {
  it('берёт основной источник и не трогает запасной без нужды', async () => {
    const f = fake()
    expect((await fetchRates(['UAH'], undefined, f)).rates).toEqual({ UAH: 45 })
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('не показывает дату из будущего', async () => {
    const rows = [...main, { date: '2099-01-01', quote: 'EUR', rate: 0.9 }]
    const table = await fetchRates(['UAH'], undefined, vi.fn(async () => json(rows)))
    expect(table.date).toBe('2026-12-25')
  })
  it('добирает недостающую валюту из запасного', async () => {
    const table = await fetchRates(['UAH', 'BTC'], '2026-12-25', fake())
    expect(table.rates).toEqual({ UAH: 45, BTC: 0.00001 })
  })
  it('переходит на запасной, если основной недоступен', async () => {
    const table = await fetchRates(['UAH'], undefined, fake(true))
    expect(table.source).toBe('currency-api')
    expect(table.rates).toEqual({ UAH: 44, BTC: 0.00001 })
  })
  it('ручной курс важнее загруженного', () => {
    expect(effectiveRates(undefined, {})).toBeUndefined()
    expect(effectiveRates(undefined, { UAH: 40 })?.rates).toEqual({ UAH: 40 })
  })
})

describe('счета', () => {
  const account: Account = { id: newId(), name: ' Карта ', currencies: ['UAH'], opening: {}, order: 0, archived: false }

  it('не даёт убрать валюту или счёт с операциями и сменить основную валюту', async () => {
    const db = new FinanceDb('accounts')
    await expect(saveAccount(db, { ...account, currencies: [] })).rejects.toThrow('валюту')
    await saveAccount(db, account)
    expect((await db.accounts.get(account.id))?.name).toBe('Карта')
    await setBaseCurrency(db, 'EUR')
    await db.saveOperation({
      id: 'o', kind: 'income', date: '2026-12-27', note: '', rateApprox: false, createdAt: 0,
      legs: [{ accountId: account.id, currency: 'UAH', amount: 100 }],
      parts: [{ categoryId: 'c', amount: 100, baseAmount: 2 }],
    })
    await expect(saveAccount(db, { ...account, currencies: ['USD'] })).rejects.toThrow('операции')
    await expect(deleteAccount(db, account.id)).rejects.toThrow('архив')
    await expect(setBaseCurrency(db, 'USD')).rejects.toThrow()
    await db.delete()
  })

  it('показывает последнюю загрузку, даже если её дата старее', async () => {
    const db = new FinanceDb('latest')
    const answer = (date: string) => vi.fn(async () => json([{ date, quote: 'UAH', rate: 45 }]))
    for (const date of ['2026-12-25', '2026-12-24']) {
      vi.stubGlobal('fetch', answer(date))
      await refreshRates(db, true)
      expect((await latestRates(db))?.date).toBe(date)
    }
    vi.unstubAllGlobals()
    await db.delete()
  })

  it('сохраняет и удаляет ручной курс', async () => {
    const db = new FinanceDb('manual')
    await setManualRate(db, 'UAH', 41.5)
    expect((await db.settings.get('manualRates'))?.value).toBe('{"UAH":41.5}')
    await setManualRate(db, 'UAH', null)
    expect((await db.settings.get('manualRates'))?.value).toBe('{}')
    await db.delete()
  })
})
