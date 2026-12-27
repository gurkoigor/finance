import { decimalsOf, parseAmount } from './money'

/**
 * Сумма из выражения калькулятора: «12,50+3×2». Умножение и деление — раньше сложения.
 * Незаконченный знак в конце не учитывается. Возвращает минимальные единицы валюты или null.
 */
export function evaluateAmount(expression: string, currency: string): number | null {
  const text = expression.replace(/\s/g, '').replace(/[+\-−×÷*/]$/, '')
  // Одно число разбирается точно и строго, без дробной арифметики.
  if (!/.[+\-−×÷*/]/.test(text)) return parseAmount(text, currency)

  const tokens = text.match(/\d*[.,]?\d+[.,]?|[+\-−×÷*/]/g)
  if (!tokens || tokens.join('') !== text) return null
  let sum = 0
  let sign = 1
  let term: number | null = null
  let operator = ''
  for (const token of tokens) {
    if (/\d/.test(token)) {
      const value = Number(token.replace(',', '.'))
      if (term === null) term = value
      else if (operator === '×' || operator === '*') term *= value
      else if (operator === '÷' || operator === '/') term /= value
      else return null
      operator = ''
    } else {
      if (term === null || operator) return null
      if (token === '+' || token === '-' || token === '−') {
        sum += sign * term
        sign = token === '+' ? 1 : -1
        term = null
      } else operator = token
    }
  }
  if (term !== null) sum += sign * term
  const minor = Math.round(Number((sum * 10 ** decimalsOf(currency)).toPrecision(15)))
  return Number.isSafeInteger(minor) ? minor || 0 : null
}
