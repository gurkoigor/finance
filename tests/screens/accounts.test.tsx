// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  account, balance, button, closed, db, field, fill, find, finish, open, prepare, press, refuses, save, saveAndClose, sees, spent, textOf,
} from './app'

beforeEach(prepare)
afterEach(finish)

const card = (opening = { USD: 100000 } as Record<string, number>) => account('card', 'Карта', opening)
const edit = async () => press('Изменить')
/** Доходы и расходы месяца на экране операций. */
const totals = async (income: string, expense: string) => {
  await press('Операции', 'nav')
  await sees('.totals', `Доходы${income}Расходы${expense}`)
}

describe('новый счёт', () => {
  it('первый счёт: вид, название, сумма — и он в общем балансе', async () => {
    await open('accounts')
    await press('Добавить счёт')
    await press('Наличные', '.group-sheet')
    fill('Название', 'Кошелёк')
    fill('Начальный остаток USD', '250,5')
    await saveAndClose()
    await balance('250,50 $')
    expect((await db.accounts.toArray())[0]).toMatchObject({ name: 'Кошелёк', group: 'cash', opening: { USD: 25050 }, archived: false })
  })

  it('без названия или с буквами вместо суммы не сохраняется', async () => {
    await open('accounts', { accounts: [card()] })
    await press('Добавить счёт')
    await press('Банковские счета', '.group-sheet')
    fill('Начальный остаток USD', 'сто')
    await save()
    await refuses('Неверный остаток USD')
    fill('Начальный остаток USD', '100')
    await save()
    await refuses('назв')
    expect(await db.accounts.count()).toBe(1)
  })
})

describe('список счетов', () => {
  it('инвестиции видны рядом со словом «Счета», но не в общем балансе', async () => {
    await open('accounts', { accounts: [card(), account('broker', 'Брокер', { USD: 500000 }, 'invest')] })
    await balance('1 000 $')
    await sees('.accounts-section h2', '6 000 $')
  })

  it('зелёная точка стоит только у счетов из общего баланса', async () => {
    await open('accounts', { accounts: [card(), { ...account('spare', 'Запас', { USD: 5000 }), inBalance: false },
      { ...account('broker', 'Брокер', { USD: 7000 }, 'invest'), inBalance: true }, account('fund', 'Фонд', { USD: 9000 }, 'invest')] })
    // 1 000 $ на карте и 70 $ у брокера.
    await balance('1 070 $')
    const marked = [...document.querySelectorAll('.nested li')].filter((li) => li.querySelector('[aria-label="В общем балансе"]'))
    expect(marked.map((li) => textOf(li.querySelector('.what')))).toEqual(['Карта', 'Брокер'])
    expect(document.querySelectorAll('[aria-label="Не в общем балансе"]')).toHaveLength(2)
    find('.hero .live-dot')
    await press('Главная', 'nav')
    await balance('1 070 $')
    expect(document.querySelector('.live-dot')).toBeNull()
  })

  it('группа сворачивается и остаётся свёрнутой', async () => {
    const accounts = [card(), account('cash', 'Кошелёк', { USD: 100 }, 'cash')]
    await open('accounts', { accounts })
    await sees('.accounts-section', 'Кошелёк')
    await press(/^Наличные/, '.accounts-section')
    expect(textOf(find('.accounts-section'))).not.toContain('Кошелёк')
    await press('Главная', 'nav')
    await press('Счета', 'nav')
    expect(button(/^Наличные/, '.accounts-section').getAttribute('aria-expanded')).toBe('false')
    expect(textOf(find('.accounts-section'))).toContain('Карта')
  })

  it('без курса сумма не теряется молча', async () => {
    await open('accounts', { accounts: [card(), account('pln', 'Злотые', { PLN: 5000 })] })
    await balance('1 000 $')
    await sees('.hero', 'Без учёта PLN: нет курса')
  })
})

describe('изменение суммы на счёте', () => {
  const withSpending = (opening?: Record<string, number>) => ({ accounts: [card(opening)], operations: [spent('a', 'card', 10000)] })

  it('стало меньше — забытый расход в «Прочее»', async () => {
    await open('accounts/card', withSpending())
    await balance('900 $')
    await edit()
    fill('Остаток USD', '850')
    await sees('.entry', 'Запишется расход 50 $, в «Прочее»')
    await saveAndClose()
    await balance('850 $')
    await totals('0 $', '150 $')
  })

  it('переключатель выключен — корректировка, расходы прежние', async () => {
    await open('accounts/card', withSpending())
    await edit()
    fill('Остаток USD', '850')
    fireEvent.click(field(/Это забытый расход/))
    await sees('.entry', 'Запишется корректировка −50 $, не доход и не расход')
    await saveAndClose()
    await balance('850 $')
    await totals('0 $', '100 $')
  })

  it('стало больше — не доход и не возврат', async () => {
    await open('accounts/card', withSpending())
    await edit()
    fill('Остаток USD', '1000')
    await saveAndClose()
    await balance('1 000 $')
    expect((await db.operations.toArray()).map((o) => o.kind).sort()).toEqual(['expense', 'fix'])
    await totals('0 $', '100 $')
  })

  it('одну валюту обменяли на другую — ни дохода, ни расхода, ни возврата', async () => {
    await open('accounts/card', withSpending({ USD: 100000, EUR: 0 }))
    await edit()
    fill('Остаток USD', '700')
    fill('Остаток EUR', '100')
    expect(textOf(find('.entry'))).not.toContain('Это забытый расход')
    await saveAndClose()
    // 700 $ и 100 € по курсу 0,5.
    await balance('900 $')
    const fixes = (await db.operations.toArray()).filter((o) => o.id !== 'a')
    expect(fixes.map((o) => [o.kind, o.legs[0].currency, o.legs[0].amount]).sort()).toEqual([['fix', 'EUR', 10000], ['fix', 'USD', -20000]])
    await totals('0 $', '100 $')
  })

  it('запись о корректировке можно открыть и удалить', async () => {
    await open('accounts/card', withSpending())
    await edit()
    fill('Остаток USD', '1000')
    await saveAndClose()
    await press(/^Корректировка/)
    await sees('.entry', 'Не считается доходом или расходом')
    await press('Удалить', '.entry')
    await closed()
    await balance('900 $')
  })
})

describe('инвестиции', () => {
  it('новая стоимость не меняет вложенное', async () => {
    await open('accounts/broker', { accounts: [account('broker', 'Брокер', { USD: 100000 }, 'invest')] })
    await press('Обновить стоимость')
    fill('Стоимость USD', '1500')
    await saveAndClose()
    await sees('main', '1 500 $')
    await balance('1 000 $')
    await press('Счета', 'nav')
    await sees('.accounts-section', 'сейчас 1 500 $')
  })
})

describe('архив и удаление', () => {
  it('счёт с операциями удалить нельзя: только в архив, и расходы остаются', async () => {
    await open('accounts/card', { accounts: [card(), account('cash', 'Кошелёк', { USD: 2000 }, 'cash')], operations: [spent('a', 'card', 10000)] })
    await edit()
    expect(textOf(find('.entry'))).not.toContain('Удалить')
    vi.mocked(confirm).mockReturnValueOnce(false)
    await press('В архив', '.entry')
    expect(vi.mocked(confirm).mock.calls[0][0]!.replace(/\s/g, ' ')).toContain('На счёте осталось 900 $')
    expect((await db.accounts.get('card'))!.archived).toBe(false)
    await press('В архив', '.entry')
    await closed()
    await press('Счета', 'nav')
    await balance('20 $')
    await sees('details', /Архив.*Карта/)
    await totals('0 $', '100 $')
  })

  it('пустой счёт удаляется, и страница возвращается к списку', async () => {
    await open('accounts/card', { accounts: [card(), account('cash', 'Кошелёк', { USD: 2000 }, 'cash')] })
    await edit()
    await press('Удалить', '.entry')
    await balance('20 $')
    await waitFor(() => find('.accounts-layout'))
    expect((await db.accounts.toArray()).map((a) => a.id)).toEqual(['cash'])
  })
})
