import { fromBase64, toBase64 } from '../sync/crypto'

/** Отпечаток или лицо через WebAuthn: проверяет сам телефон, приложение узнаёт только «да» или «нет». */
let asking = false
/** Окно с отпечатком может на миг увести приложение в фон — это не повод запирать его снова. */
export const isAsking = () => asking

async function ask<T>(action: () => Promise<T>): Promise<T> {
  asking = true
  try {
    return await action()
  } finally {
    asking = false
    // Пока окно было открыто, приложение могли и правда свернуть.
    if (document.hidden) document.dispatchEvent(new Event('visibilitychange'))
  }
}

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length))

export const hasBiometrics = async () =>
  !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false)

/** Заводит ключ на этом устройстве и возвращает его номер. */
export const addBiometrics = () => ask(async () => {
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: 'Мои финансы' },
      user: { id: random(16), name: 'Мои финансы', displayName: 'Мои финансы' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  }) as PublicKeyCredential | null
  if (!credential) throw new Error('Не получилось')
  return toBase64(new Uint8Array(credential.rawId))
})

export const checkBiometrics = (id: string) => ask(async () => {
  try {
    const credential = await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: 'public-key', id: fromBase64(id), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000,
      },
    }) as PublicKeyCredential | null
    if (!credential) return false
    // Третий бит флагов: телефон действительно проверил человека, а не просто нажатие.
    const data = new Uint8Array((credential.response as AuthenticatorAssertionResponse).authenticatorData)
    return (data[32] & 0x04) !== 0
  } catch {
    return false // отменили или не узнали — остаётся PIN
  }
})
