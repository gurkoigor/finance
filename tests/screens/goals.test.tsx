// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Goal } from '../../src/domain/types'
import { account, closed, db, field, fill, find, finish, open, prepare, press, refuses, save, saveAndClose, sees, textOf } from './app'

beforeEach(prepare)
afterEach(finish)

const cash = () => account('cash', 'Кошелёк', { USD: 100000 }, 'cash')
/** Вложили 2 000 $, сейчас стоит 3 000 $, налог с прибыли 10 %. */
const invested = () => ({
  accounts: [cash(), { ...account('broker', 'Брокер', { USD: 200000 }, 'invest'), tax: 10 }],
  operations: [{ id: 'worth', kind: 'fix' as const, date: '2026-12-10', note: '', createdAt: 1, rateApprox: false, parts: [],
    legs: [{ accountId: 'broker', currency: 'USD', amount: 100000 }] }],
})
const goal = (id: string, name: string, more: Partial<Goal> = {}): Goal =>
  ({ id, name, target: 1000000, currency: 'USD', order: 0, saved: 0, ...more })
const cards = () => [...document.querySelectorAll('.goal-card')].map(textOf)
const seesCard = (index: number, text: string) => waitFor(() => expect(cards()[index]).toContain(text))

describe('новая цель', () => {
  it('с двумя счетами считает их целиком и говорит, сколько откладывать', async () => {
    await open('accounts', invested())
    await press('Добавить цель')
    fill('Название', 'Квартира')
    fill(/^Сколько нужно/, '10000')
    fill(/^Срок/, '2027-06')
    fill('Где копится', 'cash')
    await press('Добавить ещё счёт', '.entry')
    fill('И ещё на счёте', 'broker')
    await saveAndClose()
    // 1 000 $ наличными и 2 000 $ вложенных.
    await seesCard(0, 'Квартира3 000 $из 10 000 $')
    await seesCard(0, 'Брокер2 000 $')
    // Осталось 7 000 $ на семь месяцев, с декабря по июнь.
    await seesCard(0, 'по 1 000 $ в месяц')
    expect((await db.goals.toArray())[0]).toMatchObject({ target: 1000000, deadline: '2027-06', accountId: 'cash' })
  })

  it('без суммы и без названия не сохраняется', async () => {
    await open('accounts', { accounts: [cash()] })
    await press('Добавить цель')
    await save()
    await refuses('Введите сумму цели')
    fill(/^Сколько нужно/, '100')
    await save()
    await refuses('Введите название цели')
    expect(await db.goals.count()).toBe(0)
  })

  it('в другой валюте: счёт пересчитан по курсу, рядом сумма в основной', async () => {
    await open('accounts', { accounts: [cash()] })
    await press('Добавить цель')
    fill('Название', 'Отпуск')
    fill(/^Сколько нужно/, '2000')
    fill('Валюта цели', 'EUR')
    fill('Где копится', 'cash')
    await saveAndClose()
    await seesCard(0, '500 €из 2 000 €')
    await seesCard(0, '≈ 1 000 $ из 4 000 $')
  })
})

describe('карточка цели', () => {
  it('«Потенциал» включается у одной цели и запоминается', async () => {
    await open('accounts', { ...invested(), goals: [
      goal('a', 'Квартира', { accountId: 'broker' }), goal('b', 'Машина', { accountId: 'cash', order: 1 })] })
    await seesCard(0, '2 000 $из')
    await press('Потенциал цели «Квартира»')
    // Прибыль 1 000 $ за вычетом 10 % налога.
    await seesCard(0, '2 900 $из')
    await seesCard(1, '1 000 $из')
    expect(document.querySelectorAll('.goal-mode')).toHaveLength(1)
    expect((await db.goals.get('a'))!.ahead).toBe(true)
    await press('Потенциал цели «Квартира»')
    await seesCard(0, '2 000 $из')
  })

  it('общий счёт считается один раз, и видно, какая цель его забрала', async () => {
    await open('accounts', { accounts: [cash()], goals: [
      goal('car', 'Машина', { accountId: 'cash' }), goal('flat', 'Квартира', { accountId: 'cash', deadline: '2028-12', order: 1 })] })
    await seesCard(0, 'Квартира1 000 $из')
    await seesCard(1, 'Машина0 $из')
    await seesCard(1, 'весь в цели «Квартира»')
  })

  it('«Засчитать весь счёт» вместо пустой части', async () => {
    await open('accounts', { ...invested(), goals: [goal('a', 'Квартира', { accountId: 'broker', part: true })] })
    await seesCard(0, '0 $из')
    await press('Засчитать весь счёт «Брокер»')
    await seesCard(0, '2 000 $из')
    expect(document.querySelector('.take-all')).toBeNull()
  })

  it('достигнутая цель отмечена', async () => {
    await open('accounts', { accounts: [cash()], goals: [goal('a', 'Отпуск', { target: 50000, accountId: 'cash' })] })
    await waitFor(() => find('.goal-card [aria-label="Цель достигнута"]'))
  })
})

describe('«Потенциал»', () => {
  it('не ставит отметку «достигнута» и не отнимает наличные', async () => {
    const both = { accountId: 'broker', more: [{ accountId: 'cash', saved: 0 }], target: 310000 }
    await open('accounts', { ...invested(), goals: [
      goal('a', 'Квартира', { ...both, ahead: true }), goal('b', 'Машина', { accountId: 'cash', order: 1 })] })
    // 2 900 $ у брокера после налога и те же 1 000 $ наличными.
    await seesCard(0, '3 900 $из 3 100 $')
    await seesCard(0, 'Кошелёк1 000 $')
    await seesCard(1, 'весь в цели «Квартира»')
    expect(document.querySelector('[aria-label="Цель достигнута"]')).toBeNull()
  })
})

describe('правка цели', () => {
  it('часть счёта: в цели только вписанная сумма', async () => {
    await open('accounts', { accounts: [cash()], goals: [goal('a', 'Отпуск', { accountId: 'cash' })] })
    await press(/^Отпуск/)
    await press('Часть счёта', '.entry')
    fill(/^Уже отложено на нём/, '300')
    await saveAndClose()
    await seesCard(0, '300 $из')
    await press(/^Отпуск/)
    expect(field(/^Уже отложено на нём/).value).toBe('300,00')
  })

  it('правка не сбрасывает «Потенциал»', async () => {
    await open('accounts', { ...invested(), goals: [goal('a', 'Квартира', { accountId: 'broker', ahead: true })] })
    await press(/^Квартира/)
    fill(/^Сколько нужно/, '5000')
    await saveAndClose()
    await seesCard(0, '2 900 $из 5 000 $')
  })

  it('удаление цели не трогает счёт', async () => {
    await open('accounts', { accounts: [cash()], goals: [goal('a', 'Отпуск', { accountId: 'cash' })] })
    await press(/^Отпуск/)
    fireEvent.click(await waitFor(() => find('.entry .danger')))
    await closed()
    await sees('.goals-section:not(.accounts-section)', 'Укажите сумму и срок')
    expect(await db.accounts.count()).toBe(1)
  })
})
