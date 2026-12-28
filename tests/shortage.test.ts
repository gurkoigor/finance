import { expect, it } from 'vitest'
import { shortage } from '../src/domain/ledger'
import { groupOf, inBalance, isMoney } from '../src/domain/accountGroups'
import type { Account, Operation } from '../src/domain/types'

const account = { id: 'a', name: 'Карта', currencies: ['USD', 'PLN'], opening: { USD: 10000, PLN: 500 }, order: 0, archived: false } as Account
const spent = { id: '1', kind: 'expense', date: '2026-12-01', legs: [{ accountId: 'a', currency: 'USD', amount: -4000 }], parts: [] } as unknown as Operation
const usd = (amount: number) => ({ currency: 'USD', amount })

it('предупреждает, только когда остаток в этой валюте уходит в минус', () => {
  expect(shortage(account, [spent], usd(6000))).toBeNull()
  expect(shortage(account, [spent], usd(6001))).toEqual({ available: 6000, after: -1 })
  expect(shortage(account, [spent], { currency: 'PLN', amount: 600 })).toEqual({ available: 500, after: -100 })
})

it('при правке возвращает прежнее списание и не тревожит, если стало не хуже', () => {
  expect(shortage(account, [spent], usd(10000), '1')).toBeNull()
  expect(shortage(account, [spent], usd(10001), '1')).toEqual({ available: 10000, after: -1 })
  const big = { ...spent, legs: [{ ...spent.legs[0], amount: -20000 }] } as Operation
  expect(shortage(account, [big], usd(20000), '1')).toBeNull()
})

it('кредитная карта может уходить в минус', () => {
  expect(shortage({ ...account, credit: true }, [], usd(99999))).toBeNull()
})

it('кредиты и долги не предупреждают, старые счета получают вид сами', () => {
  expect(shortage({ ...account, group: 'loan' }, [], usd(99999))).toBeNull()
  expect(shortage({ ...account, group: 'cash' }, [], usd(99999))).not.toBeNull()
  expect([groupOf(account), groupOf({ ...account, name: 'Cash' }), groupOf({ ...account, name: 'Cash', group: 'bank' })])
    .toEqual(['bank', 'cash', 'bank'])
  expect([isMoney(account), isMoney({ ...account, group: 'loan' })]).toEqual([true, false])
})

it('в общий баланс входят банки и наличные, если для счёта не выбрано иначе', () => {
  const of = (group: Account['group'], chosen?: boolean) => inBalance({ ...account, group, inBalance: chosen })
  expect([of('bank'), of('cash'), of('invest'), of('property'), of('debt')]).toEqual([true, true, false, false, false])
  expect([of('cash', false), of('invest', true)]).toEqual([false, true])
})
