import { beforeEach, expect, it, vi } from 'vitest'
import { checkPin, markHidden, markLocked, markShown, mustLock, readLock, removeLock, setPin, waitAfter, waitLeft, writeLock } from '../src/lock/lock'

const storage = () => {
  const map = new Map<string, string>()
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) }
}
beforeEach(() => {
  vi.stubGlobal('localStorage', storage())
  vi.stubGlobal('sessionStorage', storage())
})

it('без PIN ничего не запирается', () => expect(mustLock()).toBe(false))

it('PIN хранится не открытым текстом, смена сохраняет таймер и отпечаток', async () => {
  const first = await setPin('1234')
  expect(JSON.stringify(first)).not.toContain('1234')
  expect([await checkPin('1234'), await checkPin('0000')]).toEqual([true, false])
  writeLock({ ...first, minutes: 5, credential: 'x' })
  await setPin('5678')
  expect(readLock()).toMatchObject({ minutes: 5, credential: 'x' })
  expect([await checkPin('1234'), await checkPin('5678')]).toEqual([false, true])
  removeLock()
  expect(mustLock()).toBe(false)
})

it('запирается при новом запуске и после заданного времени в фоне', async () => {
  const lock = await setPin('1234')
  expect(mustLock()).toBe(false)
  markHidden(1_000)
  expect([mustLock(60_999), mustLock(61_000), mustLock(500)]).toEqual([false, true, true])
  writeLock({ ...lock, minutes: 0 })
  expect(mustLock(1_000)).toBe(true)
  markShown()
  expect(mustLock()).toBe(false)
  markLocked()
  expect(mustLock()).toBe(true)
})

it('после пяти ошибок подряд нужно ждать, и верный PIN в это время не подходит', async () => {
  await setPin('1234')
  for (let i = 0; i < 5; i++) await checkPin('0000', 1_000)
  expect(waitLeft(1_000)).toBe(30)
  expect(await checkPin('1234', 2_000)).toBe(false)
  expect(await checkPin('1234', 31_000)).toBe(true)
  expect(waitLeft(31_000)).toBe(0)
  expect([4, 5, 6, 20].map(waitAfter)).toEqual([0, 30, 60, 900])
})
