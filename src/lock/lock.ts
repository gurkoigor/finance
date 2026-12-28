import { fromBase64, newSalt, toBase64 } from '../sync/crypto'

/**
 * Замок на экран: PIN и отпечаток. Данные он не шифрует — защищает от того, кто взял разблокированный телефон.
 * Настройка своя у каждого устройства, поэтому лежит в localStorage и не попадает ни в копию, ни в Dropbox.
 */
export interface Lock {
  salt: string
  hash: string
  /** Через сколько минут в фоне спрашивать снова; 0 — сразу. */
  minutes: number
  /** Ключ для отпечатка или лица, если они включены. */
  credential?: string
}

export const PIN_LENGTH = 4
export const TIMERS: [number, string][] = [[0, 'Сразу'], [1, 'Через 1 минуту'], [5, 'Через 5 минут'], [15, 'Через 15 минут']]

const LOCK = 'lock'
const TRIES = 'lockTries'
const OPEN = 'lockOpen'
const HIDDEN_AT = 'lockHiddenAt'

/** По обычному http, как в домашней сети, браузер не даёт ни шифрования, ни отпечатка. */
export const canLock = () => !!globalThis.crypto?.subtle

export function readLock(): Lock | null {
  try {
    const lock = JSON.parse(localStorage.getItem(LOCK) ?? 'null') as Lock | null
    return lock?.salt && lock.hash ? lock : null
  } catch {
    return null
  }
}
export const writeLock = (lock: Lock) => localStorage.setItem(LOCK, JSON.stringify(lock))
export function removeLock() {
  localStorage.removeItem(LOCK)
  localStorage.removeItem(TRIES)
}

async function hashPin(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  return toBase64(new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations: 200_000 }, key, 256)))
}

/** Новый PIN; остальные настройки замка сохраняются. */
export async function setPin(pin: string): Promise<Lock> {
  const salt = newSalt()
  const lock: Lock = { minutes: 1, ...readLock(), salt, hash: await hashPin(pin, salt) }
  writeLock(lock)
  localStorage.removeItem(TRIES)
  markOpen()
  return lock
}

/** Сколько секунд ждать после стольких ошибок подряд: первые четыре бесплатно, потом 30 с, минута, две… до 15 минут. */
export const waitAfter = (errors: number) => (errors < 5 ? 0 : Math.min(900, 30 * 2 ** (errors - 5)))

const tries = () => {
  try {
    return (JSON.parse(localStorage.getItem(TRIES) ?? 'null') as { errors: number; until: number } | null) ?? { errors: 0, until: 0 }
  } catch {
    return { errors: 0, until: 0 }
  }
}
/** Сколько секунд ещё нельзя вводить PIN. Больше 15 минут не ждём, даже если часы перевели назад. */
export const waitLeft = (now = Date.now()) => Math.min(900, Math.max(0, Math.ceil((tries().until - now) / 1000)))

export async function checkPin(pin: string, now = Date.now()): Promise<boolean> {
  const lock = readLock()
  if (!lock || waitLeft(now)) return false
  if (await hashPin(pin, lock.salt) === lock.hash) {
    localStorage.removeItem(TRIES)
    return true
  }
  const errors = tries().errors + 1
  localStorage.setItem(TRIES, JSON.stringify({ errors, until: now + waitAfter(errors) * 1000 }))
  return false
}

/* Открыто ли приложение сейчас. sessionStorage переживает перезагрузку страницы (например, при обновлении), но не закрытие. */
export function markOpen() {
  sessionStorage.setItem(OPEN, '1')
  sessionStorage.removeItem(HIDDEN_AT)
}
export function markLocked() {
  sessionStorage.removeItem(OPEN)
  sessionStorage.removeItem(HIDDEN_AT)
}
export const markHidden = (now = Date.now()) => sessionStorage.setItem(HIDDEN_AT, String(now))
export const markShown = () => sessionStorage.removeItem(HIDDEN_AT)

/** Нужен ли PIN: приложение открыли заново или оно пробыло в фоне дольше заданного. */
export function mustLock(now = Date.now()): boolean {
  const lock = readLock()
  if (!lock) return false
  if (!sessionStorage.getItem(OPEN)) return true
  const hidden = sessionStorage.getItem(HIDDEN_AT)
  return hidden !== null && (now < Number(hidden) || now - Number(hidden) >= lock.minutes * 60_000)
}
