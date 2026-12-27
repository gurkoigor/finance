import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { saveAccount } from '../src/db/actions'
import { exportBackup } from '../src/db/backup'
import { FinanceDb } from '../src/db/db'
import { readRedirect } from '../src/sync/auth'
import { dropbox, LoginNeeded, type Drive } from '../src/sync/drive'
import { connect, syncNow } from '../src/sync/sync'

function fakeDrive() {
  let content: string | null = null
  let revision = 0
  const info = () => ({ rev: String(revision) })
  const drive: Drive = {
    find: async () => (content === null ? null : info()),
    read: async () => content!,
    write: async (previous, next) => {
      if ((previous?.rev ?? null) !== (content === null ? null : String(revision))) throw new Error('path/conflict')
      content = next
      revision++
      return info()
    },
  }
  return { drive, content: () => content }
}
const account = (id: string, name: string) =>
  ({ id, name, currencies: ['USD'], opening: { USD: 100 }, order: 0, archived: false })
const names = async (db: FinanceDb) => (await db.accounts.toArray()).map((a) => a.name).sort()

describe('синхронизация двух устройств', () => {
  it('переносит изменения, не теряя их при расхождении', async () => {
    const { drive, content } = fakeDrive()
    const phone = new FinanceDb('sync-phone')
    const laptop = new FinanceDb('sync-laptop')
    await saveAccount(phone, account('a', 'Карта'))
    await connect(phone, drive, 'длинный пароль', 1000)
    expect(await syncNow(phone, drive)).toBe('uploaded')
    expect(content()).not.toContain('Карта')
    expect(await syncNow(phone, drive)).toBe('same')

    await expect(connect(laptop, drive, 'не тот пароль')).rejects.toThrow('Пароль не подходит')
    await connect(laptop, drive, 'длинный пароль')
    expect(await syncNow(laptop, drive)).toBe('downloaded')
    expect(await names(laptop)).toEqual(['Карта'])
    expect(await syncNow(laptop, drive)).toBe('same')

    await saveAccount(laptop, account('b', 'Наличные'))
    expect(await syncNow(laptop, drive)).toBe('uploaded')
    expect(await syncNow(phone, drive)).toBe('downloaded')
    expect(await names(phone)).toEqual(['Карта', 'Наличные'])

    await saveAccount(phone, account('c', 'С телефона'))
    await saveAccount(laptop, account('d', 'С компьютера'))
    expect(await syncNow(phone, drive)).toBe('uploaded')
    expect(await syncNow(laptop, drive)).toBe('conflict')
    expect(await names(laptop)).toContain('С компьютера')
    expect(await syncNow(laptop, drive, 'remote')).toBe('downloaded')
    expect(await names(laptop)).toEqual(['Карта', 'Наличные', 'С телефона'])
    expect(await exportBackup(laptop)).not.toContain('"sync"')
    await phone.delete()
    await laptop.delete()
  })

  it('устройство со своими данными не затирается при подключении', async () => {
    const { drive } = fakeDrive()
    const first = new FinanceDb('sync-first')
    const second = new FinanceDb('sync-second')
    await saveAccount(first, account('a', 'Первый'))
    await saveAccount(second, account('b', 'Второй'))
    await connect(first, drive, 'длинный пароль', 1000)
    await syncNow(first, drive)
    await connect(second, drive, 'длинный пароль')
    expect(await syncNow(second, drive)).toBe('conflict')
    expect(await names(second)).toEqual(['Второй'])
    await first.delete()
    await second.delete()
  })
})

describe('Dropbox', () => {
  it('ответ входа принимается только со своей меткой', () => {
    const pending = JSON.stringify({ state: 's', verifier: 'v' })
    expect(readRedirect('', pending)).toBeNull()
    expect(readRedirect('?r=1', pending)).toBeNull()
    expect(readRedirect('?code=c&state=s', pending)).toEqual({ code: 'c', verifier: 'v' })
    expect(readRedirect('?code=c&state=x', pending)).toHaveProperty('error')
    expect(readRedirect('?code=c&state=s', null)).toHaveProperty('error')
  })
  it('нет файла — null, отозванный доступ — просьба войти, запись поверх своей версии', async () => {
    const calls: RequestInit[] = []
    const answer = (status: number, body: unknown) => (async (_: unknown, init: RequestInit) => {
      calls.push(init)
      return new Response(JSON.stringify(body), { status })
    }) as typeof fetch
    expect(await dropbox('t', answer(409, { error_summary: 'path/not_found/..' })).find()).toBeNull()
    await expect(dropbox('t', answer(409, { error_summary: 'path/other' })).find()).rejects.toThrow('409')
    await expect(dropbox('t', answer(401, {})).find()).rejects.toThrow(LoginNeeded)
    await dropbox('t', answer(200, { rev: '2' })).write({ rev: '1' }, 'x')
    expect(JSON.parse((calls.at(-1)!.headers as Record<string, string>)['Dropbox-API-Arg']).mode)
      .toEqual({ '.tag': 'update', update: '1' })
  })
})
