import { ArrowsLeftRightIcon, EqualsIcon } from '@phosphor-icons/react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { isEstimate, isRefund } from '../../domain/ledger'
import { groupOf } from '../../domain/accountGroups'
import { flowTotals } from '../../domain/history'
import type { Account, Category, Operation } from '../../domain/types'
import { CategoryIcon, iconOf, REST } from '../shared/CategoryIcon'
import { dayTitle } from '../shared/dates'
import { shortMoney } from '../shared/shortMoney'

interface Props {
  operations: Operation[]
  accounts: Account[]
  categories: Category[]
  /** Дата в строке — для списка без заголовков по дням. */
  withDate?: boolean
  /** Счёт, на странице которого показан список: его название в строках не повторяется. */
  within?: string
  onOpen: (operation: Operation) => void
}

export const newestFirst = (a: Operation, b: Operation) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt

/** Как назвать запись о новой сумме на счёте. */
export const fixTitle = (op: Operation, account?: Account) =>
  isEstimate(op, account) ? 'Новая стоимость' : account && groupOf(account) === 'invest' ? 'Корректировка' : 'Новая сумма'

export const OperationList = memo(function OperationList({ operations, accounts, categories, withDate, within, onOpen }: Props) {
  const accountOf = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts])
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const account = (id: string) => accountOf.get(id)?.name ?? '—'
  const category = (id: string) => byId.get(id)?.name ?? REST

  const title = (op: Operation) => [...new Set(op.parts.map((p) => category(p.categoryId)))].join(', ')

  /** Перевод — маршрутом: сверху откуда, снизу куда, у каждого своя сумма. */
  const route = (op: Operation) => {
    const [from, to] = op.legs
    const exchange = from.accountId === to.accountId
    return (
      <span className="route">
        <small className="muted">
          {[exchange ? 'Обмен валюты' : 'Перевод', withDate ? dayTitle(op.date) : '', op.note].filter(Boolean).join(' · ')}
        </small>
        {[from, to].map((leg, i) => (
          <span className="stop" key={i}>
            <i aria-hidden="true" />
            <span className="name">
              <span className="sr">{i ? 'Куда: ' : 'Откуда: '}</span>
              {exchange ? `${account(leg.accountId)} · ${leg.currency}` : account(leg.accountId)}
            </span>
            <span className="sum">{shortMoney(Math.abs(leg.amount), leg.currency)}</span>
          </span>
        ))}
      </span>
    )
  }

  return (
    <ul className="card">
      {operations.map((op) => (
        <li key={op.id}>
          <button className={`account operation ${isRefund(op) ? 'income' : op.kind}`} onClick={() => onOpen(op)}>
            <span className="tile" aria-hidden="true">
              {op.kind === 'transfer' ? <ArrowsLeftRightIcon className="glyph" />
                : op.kind === 'fix' ? <EqualsIcon className="glyph" weight="bold" /> : <CategoryIcon name={iconOf(byId.get(op.parts[0]?.categoryId))} />}
            </span>
            {op.kind === 'transfer' ? route(op) : (
              <>
                <span className="what">
                  {op.kind === 'fix' ? fixTitle(op, accountOf.get(op.legs[0].accountId)) : title(op)}
                  <small className="muted">
                    {[isRefund(op) ? 'Возврат' : '', withDate ? dayTitle(op.date) : '', within === op.legs[0].accountId ? '' : account(op.legs[0].accountId),
                      op.property && op.property !== within ? account(op.property) : '', op.note].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <span className="amounts">
                  <span className={op.kind !== 'fix' && op.legs[0].amount > 0 ? 'plus' : undefined}>
                    {op.legs[0].amount > 0 ? '+' : ''}{shortMoney(op.legs[0].amount, op.legs[0].currency)}
                  </span>
                  {op.original && <small className="muted">{shortMoney(op.original.amount, op.original.currency)}</small>}
                </span>
              </>
            )}
          </button>
        </li>
      ))}
    </ul>
  )
})

const plural = new Intl.PluralRules('ru')
const COUNT_WORDS: Record<Intl.LDMLPluralRule, string> = {
  zero: 'операций', one: 'операция', two: 'операции', few: 'операции', many: 'операций', other: 'операций',
}

/** Операции с будущей датой: видны, но пока нигде не посчитаны. */
export function PlannedOperations({ operations, ...list }: Omit<Props, 'withDate'>) {
  if (!operations.length) return null
  return (
    <section className="planned">
      <h2 className="day">
        <span className="day-label">Ждут своей даты<small>Пока не учтены в балансе и отчётах</small></span>
      </h2>
      <OperationList operations={operations} {...list} withDate />
    </section>
  )
}

/** Сколько дней показываем сразу и добавляем при прокрутке. */
const PAGE = 30

/** Операции по дням. С base в заголовке дня есть итог: доходы минус расходы. Список уже отсортирован. */
export function OperationDays({ operations, base, ...list }: Omit<Props, 'withDate'> & { base?: string }) {
  const days = useMemo(() => {
    const result: { day: string; own: Operation[]; net: number }[] = []
    for (const op of operations)
      if (result.at(-1)?.day === op.date) result.at(-1)!.own.push(op)
      else result.push({ day: op.date, own: [op], net: 0 })
    for (const d of result) {
      const { income, expense } = flowTotals(d.own)
      d.net = income - expense
    }
    return result
  }, [operations])

  // Вся история сразу — десятки тысяч элементов, поэтому старые дни добавляются по мере прокрутки.
  const [shown, setShown] = useState(PAGE)
  const end = useRef<HTMLDivElement>(null)
  const more = shown < days.length
  useEffect(() => {
    if (!more) return
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setShown((n) => n + PAGE), { rootMargin: '1500px' })
    observer.observe(end.current!)
    return () => observer.disconnect()
  }, [more, shown])

  return (
    <>
      {days.slice(0, shown).map(({ day, own, net }) => (
        <section key={day}>
          <h2 className="day">
            <span className="day-label">
              {dayTitle(day)}
              <small>{own.length} {COUNT_WORDS[plural.select(own.length)]}</small>
            </span>
            {base && net !== 0 && <span>{net > 0 && '+'}{shortMoney(net, base)}</span>}
          </h2>
          <OperationList operations={own} {...list} />
        </section>
      ))}
      {more && <div ref={end} />}
    </>
  )
}
