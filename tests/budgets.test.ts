import { describe, expect, it } from 'vitest'
import { addMonths } from '../src/ui/shared/dates'

describe('месяцы бюджета', () => {
  it('листает через границу года', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2027-01', -1)).toBe('2026-12')
  })
})
