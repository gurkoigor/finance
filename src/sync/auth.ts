import { DROPBOX_APP_KEY } from './config'

const PENDING_KEY = 'oauth-pending'
const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token'

export interface Token {
  access: string
  expires: number
  /** Долгий ключ: по нему приложение само продлевает вход. */
  refresh: string
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const random = (length: number) => base64url(crypto.getRandomValues(new Uint8Array(length)))
const redirectUri = () => location.origin + location.pathname

/** Вход с PKCE: секрет приложения не нужен, чужой код в приложение не загружается. */
export async function signIn(): Promise<void> {
  const state = random(16)
  const verifier = random(48)
  localStorage.setItem(PENDING_KEY, JSON.stringify({ state, verifier }))
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  location.assign('https://www.dropbox.com/oauth2/authorize?' + new URLSearchParams({
    client_id: DROPBOX_APP_KEY,
    redirect_uri: redirectUri(),
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    token_access_type: 'offline',
    state,
  }))
}

/**
 * Разбирает возврат из Dropbox. null — это обычный адрес приложения.
 * Ответ без нашей метки state отбрасывается: его мог подсунуть посторонний.
 */
export function readRedirect(search: string, pending: string | null):
  { code: string; verifier: string } | { error: string } | null {
  const params = new URLSearchParams(search)
  if (!params.has('code') && !params.has('error')) return null
  const saved = pending ? (JSON.parse(pending) as { state: string; verifier: string }) : null
  if (!saved || params.get('state') !== saved.state) return { error: 'Вход не подтверждён, попробуйте ещё раз' }
  if (params.has('error')) return { error: 'Вход в Dropbox отменён' }
  return { code: params.get('code')!, verifier: saved.verifier }
}

async function requestToken(body: Record<string, string>, fetchFn: typeof fetch): Promise<Response> {
  return fetchFn(TOKEN_URL, {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    body: new URLSearchParams({ ...body, client_id: DROPBOX_APP_KEY }),
    signal: AbortSignal.timeout(20_000),
  })
}

const token = (body: { access_token: string; expires_in: number; refresh_token?: string }, refresh: string): Token =>
  ({ access: body.access_token, expires: Date.now() + body.expires_in * 1000, refresh: body.refresh_token ?? refresh })

/** null — доступ отозван, нужен новый вход. */
export async function refreshToken(old: Token, fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<Token | null> {
  const res = await requestToken({ grant_type: 'refresh_token', refresh_token: old.refresh }, fetchFn)
  if (res.status === 400 || res.status === 401) return null
  if (!res.ok) throw new Error(`Dropbox ответил ${res.status}`)
  return token(await res.json(), old.refresh)
}

/** Вызывается до отрисовки: сразу убирает код из адреса, затем меняет его на ключ доступа. */
export function takeRedirect(): Promise<Token | { error: string }> | null {
  const result = readRedirect(location.search, localStorage.getItem(PENDING_KEY))
  if (!result) return null
  const uri = redirectUri()
  history.replaceState(null, '', `${location.pathname}#settings/sync`)
  localStorage.removeItem(PENDING_KEY)
  if ('error' in result) return Promise.resolve(result)
  return requestToken(
    { grant_type: 'authorization_code', code: result.code, code_verifier: result.verifier, redirect_uri: uri },
    (...a) => fetch(...a),
  ).then(async (res) => (res.ok ? token(await res.json(), '') : { error: `Вход не удался: Dropbox ответил ${res.status}` }))
    .catch(() => ({ error: 'Вход не удался: нет связи с Dropbox' }))
}
