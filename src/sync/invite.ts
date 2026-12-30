import type { FinanceDb } from '../db/db'
import { refreshToken, type Token } from './auth'
import { decrypt, deriveKey, encrypt, parseEnvelope } from './crypto'
import { syncState, type SyncState } from './sync'

/** Код для чужого телефона: доступ к общей папке, зашифрованный тем же PIN, что и сам файл. */
const PREFIX = 'FINANCE1'

export async function createInvite(db: FinanceDb): Promise<string> {
  const state = await syncState(db)
  const token = (await db.sync.get('token'))?.value as Token | undefined
  if (!state || !token) throw new Error('Сначала подключите Dropbox на этом телефоне')
  const { iterations, salt, iv, data } = parseEnvelope(await encrypt(token.refresh, state.key, state.salt, state.iterations))
  return [PREFIX, iterations, salt, iv, data].join(' ')
}

export const isInvite = (text: string) => text.startsWith(`${PREFIX} `) && text.split(' ').length === 5

/** Подключает этот телефон к общей базе только для просмотра; сами данные загрузит обычная синхронизация. */
export async function acceptInvite(db: FinanceDb, invite: string, pin: string, fetchFn?: typeof fetch): Promise<void> {
  if (!isInvite(invite)) throw new Error('Это не код из приложения')
  const [, rounds, salt, iv, data] = invite.split(' ')
  const iterations = Number(rounds)
  if (!(iterations > 0 && iterations <= 10_000_000)) throw new Error('Это не код из приложения')
  const key = await deriveKey(pin, salt, iterations)
  const refresh = await decrypt({ app: 'finance-sync', version: 1, iterations, salt, iv, data }, key)
  const token = await refreshToken({ access: '', expires: 0, refresh }, fetchFn)
  if (!token) throw new Error('Код больше не действует. Попросите показать новый.')
  const state: SyncState = { key, salt, iterations }
  await db.transaction('rw', db.sync, async () => {
    await db.sync.bulkPut([{ key: 'token', value: token }, { key: 'state', value: state }, { key: 'guest', value: true }])
    await db.sync.delete('status')
  })
}
