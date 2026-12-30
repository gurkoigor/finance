// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  account, balance, button, closed, db, field, fill, find, finish, moved, open, prepare, press, refuses, save, saveAndClose, sees, spent, textOf, typeSum,
} from './app'

beforeEach(prepare)
afterEach(finish)

const card = () => account('card', 'Карта', { USD: 100000 })
const cash = () => account('cash', 'Кошелёк', { USD: 20000 }, 'cash')
const rows = () => [...document.querySelectorAll('.operations-layout .operation')].map(textOf)

describe('новая операция', () => {
  it('расход: сумма с клавиатуры, категория, баланс уменьшился', async () => {
    await open('home', { accounts: [card()] })
    await balance('1 000 $')
    await press('Добавить операцию')
    typeSum('12+3,5')
    expect(field('Сумма').value).toBe('15,50')
    await press(/Категория/, '.entry')
    await press('Продукты', '.picker')
    await saveAndClose()

    await balance('984,50 $')
    const [op] = await db.operations.toArray()
    expect(op).toMatchObject({ kind: 'expense', date: '2026-12-15', legs: [{ accountId: 'card', currency: 'USD', amount: -1550 }] })
    expect(op.parts).toMatchObject([{ categoryId: 'category-0', amount: 1550 }])
    await sees('main', 'Продукты')
  })

  it('без суммы не записывается', async () => {
    await open('operations', { accounts: [card()] })
    await press('Добавить операцию', '.dock')
    typeSum('')
    await save()
    await refuses('Введите сумму')
    expect(await db.operations.count()).toBe(0)
  })

  it('покупка в другой валюте списывается по курсу', async () => {
    await open('operations', { accounts: [card()] })
    await press('Добавить операцию', '.dock')
    fill('Валюта суммы', 'EUR')
    typeSum('10')
    expect(field(/Списано со счёта, USD/).value).toBe('20,00')
    await saveAndClose()
    expect((await db.operations.toArray())[0]).toMatchObject({
      legs: [{ currency: 'USD', amount: -2000 }], original: { currency: 'EUR', amount: 1000 },
    })
  })

  it('перевод меняет оба счёта и не попадает в расходы', async () => {
    await open('operations', { accounts: [card(), cash()] })
    await press('Добавить операцию', '.dock')
    await press('Перевод', '.entry')
    typeSum('300')
    await saveAndClose()
    expect((await db.operations.toArray())[0]).toMatchObject({
      kind: 'transfer', parts: [], legs: [{ accountId: 'card', amount: -30000 }, { accountId: 'cash', amount: 30000 }],
    })
    await sees('.totals', /Доходы0 \$Расходы0 \$/)
    await press('Счета', 'nav')
    await sees('.accounts-layout', /Карта700 \$/)
    await sees('.accounts-layout', /Кошелёк500 \$/)
    await balance('1 200 $')
  })

  it('чек на две категории: вторая сумма вычитается из первой', async () => {
    await open('operations', { accounts: [card()] })
    await press('Добавить операцию', '.dock')
    typeSum('100')
    await press('Добавить категорию', '.entry')
    await press('Транспорт', '.picker')
    await waitFor(() => find('.amount-step'))
    typeSum('30', '.amount-step')
    await saveAndClose()
    const [op] = await db.operations.toArray()
    expect(op.legs[0].amount).toBe(-10000)
    expect(op.parts.map((p) => [p.categoryId, p.amount]).sort()).toEqual([['', 7000], ['category-2', 3000]])
  })

  it('предупреждает, если на счёте столько нет, но записать даёт', async () => {
    await open('operations', { accounts: [card()] })
    await press('Добавить операцию', '.dock')
    typeSum('1500')
    await sees('.entry', 'На счёте только 1 000 $')
    await saveAndClose()
    expect(await db.operations.count()).toBe(1)
  })
})

describe('готовая операция', () => {
  it('правка суммы меняет ту же запись', async () => {
    await open('operations', { accounts: [card()], operations: [spent('a', 'card', 5000)] })
    await press(/Продукты/, '.operations-layout')
    fireEvent.click(field('Сумма'))
    fill('Сумма', '80')
    typeSum('')
    await saveAndClose()
    await waitFor(() => expect(rows()).toEqual([expect.stringMatching(/Продукты.*80 \$/)]))
    expect((await db.operations.toArray()).map((o) => [o.id, o.legs[0].amount])).toEqual([['a', -8000]])
  })

  it('удаляется только после подтверждения', async () => {
    await open('operations', { accounts: [card()], operations: [spent('a', 'card', 5000)] })
    await press(/Продукты/, '.operations-layout')
    vi.mocked(confirm).mockReturnValueOnce(false)
    await press('Удалить', '.entry')
    expect(await db.operations.count()).toBe(1)
    await press('Удалить', '.entry')
    await closed()
    expect(await db.operations.count()).toBe(0)
  })
})

describe('фильтры', () => {
  const all = () => ({
    accounts: [card(), cash(), account('broker', 'Брокер', { USD: 0 }, 'invest')],
    operations: [spent('a', 'card', 1000), spent('b', 'cash', 2000), moved('c', 'card', 'cash', 3000), moved('d', 'cash', 'broker', 4000),
      spent('old', 'card', 9000, '2026-11-10')],
  })

  it('несколько счетов сразу, «Снять все» и возврат ко всем', async () => {
    await open('operations', all())
    await waitFor(() => expect(rows()).toHaveLength(4))
    await press('Все счета')
    await press('Снять все', '.filter-sheet')
    expect((button('Отметьте хотя бы одно', '.filter-sheet') as HTMLButtonElement).disabled).toBe(true)
    const tick = (name: string) => fireEvent.click([...document.querySelectorAll('.filter-sheet .full label')].find((l) => textOf(l) === name)!)
    tick('Карта')
    tick('Брокер')
    await press('Показать', '.filter-sheet')
    // Трата с карты и два перевода; трата наличными не показана.
    expect(rows()).toHaveLength(3)
    await sees('.totals', /Расходы10 \$/)
    await press('Счета: 2', '.filters')
    await press('Выбрать все', '.filter-sheet')
    await press('Показать', '.filter-sheet')
    expect(rows()).toHaveLength(4)
    button('Все счета')
  })

  it('вид, месяц и поиск', async () => {
    await open('operations', all())
    await press('Переводы', '.kinds')
    expect(rows()).toHaveLength(2)
    await press('Расходы', '.kinds')
    await sees('.totals', /Расходы30 \$/)
    fireEvent.change(find('.filters select'), { target: { value: '' } })
    expect(rows()).toHaveLength(3)
    await sees('.totals', /Расходы120 \$/)
    fireEvent.change(find('.operation-search'), { target: { value: 'кошел' } })
    expect(rows()).toEqual([expect.stringMatching(/Кошелёк.*20 \$/)])
  })
})
