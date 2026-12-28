/** Файл в Dropbox: AES-GCM, ключ выводится из пароля через PBKDF2. Короткий PIN можно подобрать перебором, имея сам файл. */
export interface Envelope {
  app: 'finance-sync'
  version: 1
  iterations: number
  salt: string
  iv: string
  data: string
}

export const ITERATIONS = 600_000

export const toBase64 = (bytes: Uint8Array): string => {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

export const newSalt = (): string => toBase64(crypto.getRandomValues(new Uint8Array(16)))

/** Ключ неизвлекаемый: его можно хранить на устройстве, не храня пароль. */
export async function deriveKey(password: string, salt: string, iterations = ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

export async function encrypt(text: string, key: CryptoKey, salt: string, iterations = ITERATIONS): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text))
  const envelope: Envelope = {
    app: 'finance-sync', version: 1, iterations, salt, iv: toBase64(iv), data: toBase64(new Uint8Array(data)),
  }
  return JSON.stringify(envelope)
}

export function parseEnvelope(file: string): Envelope {
  let e: Partial<Envelope> | null = null
  try {
    e = JSON.parse(file) as Partial<Envelope>
  } catch { /* не JSON — ниже общая ошибка */ }
  if (e?.app !== 'finance-sync' || e.version !== 1 || !e.salt || !e.iv || !e.data || !e.iterations)
    throw new Error('Файл в Dropbox повреждён или создан другой версией приложения')
  return e as Envelope
}

export async function decrypt(envelope: Envelope, key: CryptoKey): Promise<string> {
  try {
    const data = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(envelope.iv) }, key, fromBase64(envelope.data))
    return new TextDecoder().decode(data)
  } catch {
    throw new Error('PIN не подходит к файлу в Dropbox')
  }
}
