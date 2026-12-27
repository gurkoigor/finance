/** Суммы хранятся целыми числами в минимальных единицах валюты. */

const DECIMALS: Record<string, number> = {
  BIF: 0, CLP: 0, ISK: 0, JPY: 0, KRW: 0, VND: 0,
  BHD: 3, JOD: 3, KWD: 3, OMR: 3, TND: 3,
  BTC: 8, ETH: 8,
}

export const decimalsOf = (currency: string): number => DECIMALS[currency] ?? 2

function toSafe(value: bigint): number {
  const n = Number(value)
  if (!Number.isSafeInteger(n)) throw new RangeError('Сумма слишком большая')
  return n
}

/** Десятичное число как дробь digits / 10^scale. Понимает запись вида 1.5e-7. */
function toFraction(text: string): { digits: bigint; scale: number } {
  const m = /^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text)
  if (!m) throw new RangeError(`Не число: ${text}`)
  const [, sign, int, frac = '', exp = '0'] = m
  let digits = BigInt(int + frac)
  let scale = frac.length - Number(exp)
  if (scale < 0) {
    digits *= 10n ** BigInt(-scale)
    scale = 0
  }
  return { digits: sign ? -digits : digits, scale }
}

/** Деление с округлением половины от нуля. */
function divRound(a: bigint, b: bigint): bigint {
  const negative = a < 0n !== b < 0n
  const x = a < 0n ? -a : a
  const y = b < 0n ? -b : b
  const q = (x * 2n + y) / (y * 2n)
  return negative ? -q : q
}

/** «1 234,56» → 123456. Возвращает null, если ввод непонятен или знаков больше, чем у валюты. */
export function parseAmount(input: string, currency: string): number | null {
  const text = input.replace(/\s/g, '').replace(',', '.')
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(text)
  if (!m) return null
  const [, sign, int, frac = ''] = m
  const decimals = decimalsOf(currency)
  if ((!int && !frac) || frac.length > decimals) return null
  const value = Number(int + frac.padEnd(decimals, '0'))
  if (!Number.isSafeInteger(value)) return null
  return sign && value !== 0 ? -value : value
}

/** Значение для поля ввода: 123456 → «1234,56». */
export function amountToInput(amount: number, currency: string): string {
  return formatAmount(amount, currency).slice(0, -currency.length - 1).replace(/\u00a0/g, '').replace('−', '-')
}

export function formatAmount(amount: number, currency: string): string {
  const decimals = decimalsOf(currency)
  const digits = String(Math.abs(amount)).padStart(decimals + 1, '0')
  const int = digits.slice(0, digits.length - decimals).replace(/\B(?=(\d{3})+$)/g, '\u00a0')
  const frac = decimals ? ',' + digits.slice(-decimals) : ''
  return `${amount < 0 ? '−' : ''}${int}${frac}\u00a0${currency}`
}

/**
 * Пересчёт по курсам к общей базе: fromPerBase и toPerBase — сколько единиц
 * валюты стоит одна единица базы (как в ответах сервисов курсов).
 */
export function convertAmount(
  amount: number,
  from: string,
  to: string,
  fromPerBase: number,
  toPerBase: number,
): number {
  if (!(fromPerBase > 0) || !(toPerBase > 0)) throw new RangeError('Курс должен быть больше нуля')
  if (from === to) return amount
  const f = toFraction(String(fromPerBase))
  const t = toFraction(String(toPerBase))
  const num = BigInt(amount) * t.digits * 10n ** BigInt(f.scale + decimalsOf(to))
  const den = f.digits * 10n ** BigInt(t.scale + decimalsOf(from))
  return toSafe(divRound(num, den))
}

/**
 * Делит total пропорционально весам так, что сумма частей равна total
 * (остаток копеек уходит частям с наибольшим хвостом).
 */
export function allocate(total: number, weights: number[]): number[] {
  if (weights.length === 0 || weights.some((w) => w < 0)) throw new RangeError('Неверные веса')
  const sum = weights.reduce((a, w) => a + BigInt(w), 0n)
  if (sum === 0n) throw new RangeError('Неверные веса')
  const abs = BigInt(Math.abs(total))
  const parts = weights.map((w) => (abs * BigInt(w)) / sum)
  let rest = abs - parts.reduce((a, p) => a + p, 0n)
  const order = weights
    .map((w, i) => ({ i, tail: (abs * BigInt(w)) % sum }))
    .sort((a, b) => (a.tail === b.tail ? a.i - b.i : a.tail > b.tail ? -1 : 1))
  for (const { i } of order) {
    if (rest === 0n) break
    parts[i] += 1n
    rest -= 1n
  }
  const sign = total < 0 ? -1 : 1
  return parts.map((p) => toSafe(p) * sign || 0)
}
