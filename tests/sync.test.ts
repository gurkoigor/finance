import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { deleteOperation, saveAccount } from '../src/db/actions'
import { exportBackup } from '../src/db/backup'
import { FinanceDb } from '../src/db/db'
import { readRedirect } from '../src/sync/auth'
import { dropbox, FileChanged, LoginNeeded, type Drive } from '../src/sync/drive'
import { acceptInvite, createInvite } from '../src/sync/invite'
import { connect, isGuest, syncNow } from '../src/sync/sync'
import type { Operation } from '../src/domain/types'

function fakeDrive() {
  let content: string | null = null
  let revision = 0
  const info = () => ({ rev: String(revision) })
  const drive: Drive = {
    find: async () => (content === null ? null : info()),
    read: async () => content!,
    write: async (previous, next) => {
      if ((previous?.rev ?? null) !== (content === null ? null : String(revision))) throw new FileChanged()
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

    await expect(connect(laptop, drive, 'не тот пароль')).rejects.toThrow('PIN не подходит')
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
    expect(await syncNow(laptop, drive)).toBe('merged')
    expect(await syncNow(phone, drive)).toBe('downloaded')
    for (const db of [phone, laptop]) expect(await names(db)).toEqual(['Карта', 'Наличные', 'С компьютера', 'С телефона'])
    for (const db of [phone, laptop]) expect(await syncNow(db, drive)).toBe('same')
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

const spent = (id: string, amount: number, note = ''): Operation => ({
  id, kind: 'expense', date: '2026-12-01', note, createdAt: 1, rateApprox: false,
  legs: [{ accountId: 'a', currency: 'USD', amount: -amount }], parts: [{ categoryId: '', amount, baseAmount: amount }],
})
const ids = async (db: FinanceDb) => (await db.operations.toArray()).map((o) => o.id).sort()

describe('объединение записей', () => {
  async function pair(name: string) {
    const { drive } = fakeDrive()
    const [one, two] = [new FinanceDb(`${name}-1`), new FinanceDb(`${name}-2`)]
    await saveAccount(one, account('a', 'Карта'))
    for (const id of ['1', '2']) await one.saveOperation(spent(id, 10))
    await connect(one, drive, '1234', 1000)
    await syncNow(one, drive)
    await connect(two, drive, '1234')
    await syncNow(two, drive)
    return { drive, one, two, done: () => Promise.all([one.delete(), two.delete()]) }
  }

  it('записи, удаления и правки обоих устройств сходятся', async () => {
    const { drive, one, two, done } = await pair('merge-all')
    await one.saveOperation(spent('3', 30))
    await deleteOperation(one, '1')
    await two.saveOperation(spent('4', 40))
    await two.saveOperation(spent('2', 25, 'поправил'))
    await syncNow(one, drive)
    expect(await syncNow(two, drive)).toBe('merged')
    await syncNow(one, drive)
    for (const db of [one, two]) {
      expect(await ids(db)).toEqual(['2', '3', '4'])
      expect((await db.operations.get('2'))!.note).toBe('поправил')
    }
    await done()
  })

  it('удалил один, поправил другой — запись остаётся', async () => {
    const { drive, one, two, done } = await pair('merge-delete')
    await deleteOperation(one, '1')
    await two.saveOperation(spent('1', 15))
    await syncNow(one, drive)
    await syncNow(two, drive)
    await syncNow(one, drive)
    for (const db of [one, two]) expect(await ids(db)).toEqual(['1', '2'])
    await done()
  })

  it('счёт удалили, а на другом устройстве по нему записали операцию — счёт возвращается', async () => {
    const { drive, one, two, done } = await pair('merge-account')
    await saveAccount(one, { ...account('b', 'Новый'), order: 1 })
    await syncNow(one, drive)
    await syncNow(two, drive)
    await one.accounts.delete('b')
    await two.saveOperation({ ...spent('5', 5), legs: [{ accountId: 'b', currency: 'USD', amount: -5 }] })
    await syncNow(one, drive)
    await syncNow(two, drive)
    await syncNow(one, drive)
    for (const db of [one, two]) expect(await names(db)).toEqual(['Карта', 'Новый'])
    await done()
  })

  it('другое устройство записало файл посреди синхронизации — ничего не теряется', async () => {
    const { drive, one, two, done } = await pair('merge-race')
    await one.saveOperation(spent('3', 30))
    await two.saveOperation(spent('4', 40))
    let raced = false
    const racing: Drive = {
      ...drive,
      write: async (previous, content) => {
        if (!raced) {
          raced = true
          await syncNow(two, drive)
        }
        return drive.write(previous, content)
      },
    }
    expect(await syncNow(one, racing)).toBe('merged')
    await syncNow(two, drive)
    for (const db of [one, two]) expect(await ids(db)).toEqual(['1', '2', '3', '4'])
    await done()
  })

  it('ввели операцию, пока файл скачивался, — она остаётся и отправляется', async () => {
    const { drive, one, two, done } = await pair('merge-typing')
    await two.saveOperation(spent('4', 40))
    await syncNow(two, drive)
    let typed = false
    const slow: Drive = {
      ...drive,
      read: async () => {
        if (!typed) await one.saveOperation(spent('3', 30))
        typed = true
        return drive.read()
      },
    }
    expect(await syncNow(one, slow)).toBe('merged')
    await syncNow(two, drive)
    for (const db of [one, two]) expect(await ids(db)).toEqual(['1', '2', '3', '4'])
    await done()
  })
})

describe('телефон для просмотра', () => {
  const answer = (async () => new Response(JSON.stringify({ access_token: 'new', expires_in: 14400 }))) as unknown as typeof fetch

  it('подключается по коду и PIN, видит изменения, но свои не отправляет', async () => {
    const { drive, content } = fakeDrive()
    const owner = new FinanceDb('view-owner')
    const viewer = new FinanceDb('view-phone')
    await saveAccount(owner, account('a', 'Карта'))
    await connect(owner, drive, '1234', 1000)
    await owner.sync.put({ key: 'token', value: { access: 'x', expires: 0, refresh: 'секретный-ключ' } })
    await syncNow(owner, drive)
    const invite = await createInvite(owner)
    expect(invite).not.toContain('секретный-ключ')

    await expect(acceptInvite(viewer, invite, '0000', answer)).rejects.toThrow('PIN не подходит')
    await expect(acceptInvite(viewer, 'https://example.com', '1234', answer)).rejects.toThrow('не код из приложения')
    expect(await isGuest(viewer)).toBe(false)
    await acceptInvite(viewer, invite, '1234', answer)
    expect(await isGuest(viewer)).toBe(true)
    expect(await syncNow(viewer, drive)).toBe('downloaded')
    expect(await names(viewer)).toEqual(['Карта'])
    expect(await syncNow(viewer, drive)).toBe('same')

    // Даже если что-то изменилось в обход экрана, общая база не меняется, а просмотр возвращается к ней.
    const before = content()
    await saveAccount(viewer, account('b', 'Чужой'))
    expect(await syncNow(viewer, drive, 'local')).toBe('downloaded')
    expect(content()).toBe(before)
    expect(await names(viewer)).toEqual(['Карта'])

    await saveAccount(owner, account('c', 'Новый'))
    await syncNow(owner, drive)
    expect(await syncNow(viewer, drive)).toBe('downloaded')
    expect(await names(viewer)).toEqual(['Карта', 'Новый'])
    await owner.delete()
    await viewer.delete()
  })

  it('без общей базы ничего не создаёт', async () => {
    const { drive, content } = fakeDrive()
    const viewer = new FinanceDb('view-empty')
    await connect(viewer, drive, '1234', 1000)
    await viewer.sync.put({ key: 'guest', value: true })
    await expect(syncNow(viewer, drive)).rejects.toThrow('Общей базы пока нет')
    expect(content()).toBeNull()
    await viewer.delete()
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
