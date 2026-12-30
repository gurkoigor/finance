// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { account, button, closed, db, field, fill, find, finish, moved, open, prepare, press, saveAndClose, spent, typeSum } from './app'

beforeEach(prepare)
afterEach(finish)

const card = () => account('card', 'Карта', { USD: 100000 })
const cash = () => account('cash', 'Кошелёк', { USD: 5000 }, 'cash')
const broker = () => account('broker', 'Брокер', { USD: 0 }, 'invest')
const refuse = () => vi.mocked(confirm).mockReturnValue(false)
const opened = () => waitFor(() => find('.entry'))

describe('закрытие формы', () => {
  it('без правок закрывается сразу', async () => {
    refuse()
    await open('operations', { accounts: [card(), cash()], operations: [spent('1', 'card', 1000)] })
    await press('Добавить операцию', '.dock')
    await press('Закрыть', '.entry')
    await closed()
    await press(/^Продукты/)
    await press('Закрыть', '.entry')
    await closed()
    await press('Счета', '.dock')
    for (const name of ['Добавить цель', /Карта/]) {
      await press(name)
      if (name !== 'Добавить цель') await press(/^Изменить/)
      await press('Закрыть', '.entry')
      await closed()
    }
    expect(confirm).not.toHaveBeenCalled()
  })

  it('новая операция с суммой спрашивает и остаётся, если отказаться', async () => {
    refuse()
    await open('operations', { accounts: [card()] })
    await press('Добавить операцию', '.dock')
    typeSum('25')
    await press('Закрыть', '.entry')
    expect(confirm).toHaveBeenCalledWith('Выйти без сохранения? Изменения пропадут.')
    expect(field('Сумма').value).toBe('25,00')
    vi.mocked(confirm).mockReturnValue(true)
    await press('Закрыть', '.entry')
    await closed()
    expect(await db.operations.count()).toBe(0)
  })

  it('записанная операция спрашивает и о дате', async () => {
    refuse()
    await open('operations', { accounts: [card()], operations: [spent('1', 'card', 1000)] })
    await press(/^Продукты/)
    fill('Дата', '2026-12-01')
    await press('Закрыть', '.entry')
    expect(confirm).toHaveBeenCalledTimes(1)
    find('.entry')
  })

  it('цель спрашивает, а после сохранения вопроса нет', async () => {
    refuse()
    await open('accounts', { accounts: [cash()] })
    await press('Добавить цель')
    fill('Название', 'Отпуск')
    await press('Закрыть', '.entry')
    expect(confirm).toHaveBeenCalledTimes(1)
    fill(/^Сколько нужно/, '100')
    await saveAndClose()
    expect(confirm).toHaveBeenCalledTimes(1)
  })
})

describe('новый перевод', () => {
  const route = async () => {
    await press('Добавить операцию', '.dock')
    await press('Перевод', '.entry header')
    return [field('Откуда').value, field('Куда').value]
  }
  it('повторяет путь последнего', async () => {
    await open('operations', { accounts: [card(), cash(), broker()], operations: [
      { ...moved('1', 'card', 'cash', 100), createdAt: 1 }, { ...moved('2', 'card', 'broker', 100), createdAt: 2 }] })
    expect(await route()).toEqual(['card|USD', 'broker|USD'])
  })
  it('пропускает счёт из архива', async () => {
    await open('operations', { accounts: [card(), cash(), { ...broker(), archived: true }], operations: [
      { ...moved('1', 'cash', 'card', 100), createdAt: 1 }, { ...moved('2', 'card', 'broker', 100), createdAt: 2 }] })
    expect(await route()).toEqual(['cash|USD', 'card|USD'])
  })
})

describe('фокус', () => {
  it('переходит в форму, страница под ней недоступна, потом всё возвращается', async () => {
    await open('accounts', { accounts: [cash()] })
    await waitFor(() => button('Добавить цель'))
    const plus = button('Добавить цель')
    plus.focus()
    fireEvent.click(plus)
    const form = await opened()
    expect(form.getAttribute('role')).toBe('dialog')
    expect(document.activeElement).toBe(form)
    expect(plus.closest('[inert]')).not.toBeNull()
    expect(form.closest('[inert]')).toBeNull()
    await press('Закрыть', '.entry')
    await closed()
    await waitFor(() => expect(document.activeElement).toBe(plus))
    expect(document.querySelector('[inert]')).toBeNull()
  })

  it('после выбора вида счёта возвращается на «+», хотя окон было два', async () => {
    await open('accounts', { accounts: [cash()] })
    await waitFor(() => button('Добавить счёт'))
    const plus = button('Добавить счёт')
    plus.focus()
    fireEvent.click(plus)
    await waitFor(() => button('Наличные', '.group-picker'))
    button('Наличные', '.group-picker').focus()
    await press('Наличные', '.group-picker')
    expect(document.activeElement).toBe(await opened())
    await press('Закрыть', '.entry')
    await closed()
    await waitFor(() => expect(document.activeElement).toBe(plus))
    expect(document.querySelector('[inert]')).toBeNull()
  })

  it('выбор категории закрывает форму под собой и возвращает фокус в неё', async () => {
    await open('operations', { accounts: [card()] })
    await press('Добавить операцию', '.dock')
    typeSum('25')
    const row = find('.entry button.pick') as HTMLElement
    row.focus()
    fireEvent.click(row)
    const picker = await waitFor(() => find('.picker'))
    expect(document.activeElement).toBe(picker)
    expect(row.closest('[inert]')).not.toBeNull()
    await press('Новая', '.picker')
    await waitFor(() => button('Значок: корзина', '.picker'))
    await press('Назад', '.picker')
    await waitFor(() => find('.picker [aria-label="Поиск категории"]'))
    await press('Назад', '.picker')
    await waitFor(() => expect(document.activeElement).toBe(row))
    expect(row.closest('[inert]')).toBeNull()
  })
})
