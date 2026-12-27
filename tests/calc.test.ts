import { describe, expect, it } from 'vitest'
import { evaluateAmount } from '../src/domain/calc'

describe('калькулятор суммы', () => {
  const usd = (text: string) => evaluateAmount(text, 'USD')
  it('одно число', () => expect(usd('12,50')).toBe(1250))
  it('умножение раньше сложения', () => expect(usd('10+2×3−1')).toBe(1500))
  it('без ошибок дробной арифметики', () => expect(usd('0,1+0,2')).toBe(30))
  it('деление округляется до копеек', () => expect(usd('10÷3')).toBe(333))
  it('знак в конце не мешает', () => expect(usd('7+')).toBe(700))
  it('непонятный ввод и деление на ноль дают null', () => {
    for (const text of ['', '1÷0', '1++2', 'abc', '1,2,3+1']) expect(usd(text)).toBeNull()
  })
})
