// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { App } from '../../src/ui/App'
import { account, closed, db, find, finish, moved, open, press, prepare, sees, spent, textOf } from './app'

beforeEach(prepare)
afterEach(finish)

const goal = { id: 'g', name: 'Отпуск', target: 500000, currency: 'USD', saved: 0, accountId: 'broker', order: 0 }

it('на телефоне для просмотра видно всё, а изменить нельзя ничего', async () => {
  await db.sync.put({ key: 'guest', value: true })
  await open('home', {
    accounts: [account('card', 'Карта', { USD: 100000 }), account('broker', 'Брокер', { USD: 200000 }, 'invest')],
    operations: [{ ...spent('1', 'card', 1000), note: 'Рынок' }, moved('2', 'card', 'broker', 5000)], goals: [goal],
  })
  const change = /добавить|изменить|задать|скопировать|обновить стоимость|удалить|сохранить|повторить/i
  const nothingToChange = () => expect(screen.queryAllByRole('button', { name: change }).map(textOf)).toEqual([])

  await sees('.recent', 'Продукты')
  nothingToChange()
  await press(/^Продукты/)
  await sees('.entry', 'Рынок')
  expect(document.querySelector('.entry input, .entry select')).toBeNull()
  nothingToChange()
  await press('Закрыть', '.entry')
  await closed()

  for (const page of ['operations', 'accounts', 'accounts/card', 'accounts/broker', 'reports/budget']) {
    cleanup()
    history.replaceState(null, '', `#${page}`)
    render(<App />)
    await screen.findByRole('navigation')
    await waitFor(() => expect(textOf(find('main')).length).toBeGreaterThan(20))
    if (page === 'accounts') {
      await sees('.goals', 'Отпуск')
      expect(find('.goal-open').tagName).toBe('DIV')
    }
    nothingToChange()
  }

  // Страницы, которые меняют данные, не открываются и по прямому адресу.
  for (const page of ['backup', 'saldo', 'categories']) {
    cleanup()
    history.replaceState(null, '', `#settings/${page}`)
    render(<App />)
    await sees('main', 'Просмотр')
    expect(document.querySelector('main input, main select')).toBeNull()
  }
})
