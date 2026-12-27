import { ChartBarIcon, TrendDownIcon, TrendUpIcon } from '@phosphor-icons/react'
import { Fragment, useState } from 'react'
import { balanceHistory, flowHistory, lastMonths } from '../domain/history'
import type { ManualRates } from '../domain/rates'
import type { Account, Month, Operation, RateTable } from '../domain/types'
import { formatMonth, today } from './dates'
import { InfoButton } from './InfoButton'
import { MonthChart } from './MonthChart'
import { shortMoney } from './shortMoney'
import { useMonthRates } from './useMonthRates'

interface Props {
  accounts: Account[]
  operations: Operation[]
  base: string
  rates?: RateTable
  manual: ManualRates
}

const percent = (share: number) =>
  share.toLocaleString('ru-RU', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })

const signed = (amount: number, base: string) => `${amount > 0 ? '+' : ''}${shortMoney(amount, base)}`

/** Два графика по месяцам: как растёт баланс и сколько приходит и уходит. */
export function Trends({ accounts, operations, base, rates, manual }: Props) {
  const [count, setCount] = useState(6)
  const [accountId, setAccountId] = useState('')
  const [picked, setPicked] = useState<Month | null>(null)
  const months = lastMonths(today().slice(0, 7), count)
  const selected = picked && months.includes(picked) ? months.indexOf(picked) : months.length - 1
  const month = months[selected]

  const active = accounts.filter((a) => !a.archived)
  const chosen = active.filter((a) => !accountId || a.id === accountId)
  // Месяц перед окном нужен, чтобы посчитать изменение за первый из них.
  const history = [lastMonths(months[0], 2)[0], ...months]
  const { ratesFor, loading } = useMonthRates(history, [base, ...chosen.flatMap((a) => a.currencies)], manual, rates)
  const points = balanceHistory({
    accounts: chosen, allAccounts: accountId ? accounts : active, operations, base, months, ratesFor,
  })
  const balance = points.map((p) => p.balance)
  const flow = flowHistory(accountId
    ? operations.filter((o) => o.legs.some((l) => l.accountId === accountId)) : operations, months)

  const { balance: now, noRate, change } = points[selected]
  const before = now !== null && change ? now - change.total : null
  const parts: [string, number][] = change ? [
    ['Доходы − расходы', change.flow],
    ['Курсовая разница', change.exchange],
    ['Новые счета', change.opening],
    ['Переводы', change.transfers],
  ] : []
  const income = flow.income[selected] ?? 0
  const expense = flow.expense[selected] ?? 0

  return (
    <>
      <section className="card widget">
        <div className="head">
          <h2 className="title"><TrendUpIcon className="glyph" weight="bold" />Баланс по месяцам</h2>
          <InfoButton title="Баланс по месяцам">
            <p>Остатки на конец месяца по курсу на этот день, текущий месяц — по сегодняшнему.</p>
            <p>Доходы и расходы — по курсу на дату операции. Курсовая разница — то, что изменилось из-за курса, включая разницу при обмене валют.</p>
            <dl>
              {months.map((m, i) => (
                <Fragment key={m}>
                  <dt>{formatMonth(m)}</dt>
                  <dd>{balance[i] === null ? '—' : shortMoney(balance[i]!, base)}</dd>
                </Fragment>
              ))}
            </dl>
          </InfoButton>
        </div>
        <div className="filters">
          <select aria-label="Счёт" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Все счета</option>
            {active.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select aria-label="Период" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            <option value={6}>6 месяцев</option>
            <option value={12}>12 месяцев</option>
          </select>
        </div>
        <div>
          <p className="muted">{formatMonth(month)}</p>
          <p className="chart-value">{now === null ? (loading ? '…' : '—') : shortMoney(now, base)}</p>
          {!loading && noRate && <p className="muted">Нет курса на конец месяца. Он загрузится при подключении к сети.</p>}
          {change && (
            <p className={`delta ${change.total < 0 ? 'error' : 'plus'}`}>
              {change.total < 0 ? <TrendDownIcon className="glyph" weight="bold" /> : <TrendUpIcon className="glyph" weight="bold" />}
              {signed(change.total, base)}
              {before! > 0 && ` (${percent(change.total / before!)})`}
              <span className="muted"> за месяц</span>
            </p>
          )}
        </div>
        {change && (
          <dl className="breakdown">
            {parts.filter(([, value], i) => value !== 0 || i === 0).map(([name, value]) => (
              <Fragment key={name}>
                <dt>{name}</dt>
                <dd>{signed(value, base)}</dd>
              </Fragment>
            ))}
          </dl>
        )}
        <MonthChart months={months} base={base} selected={selected} onSelect={(i) => setPicked(months[i])}
          series={[{ name: 'Баланс', color: 'var(--series-1)', values: balance }]} />
      </section>

      <section className="card widget">
        <h2 className="title"><ChartBarIcon className="glyph" weight="bold" />Доходы и расходы</h2>
        <dl className="legend">
          <div><dt><i style={{ background: 'var(--series-3)' }} />Доходы</dt><dd>{shortMoney(income, base)}</dd></div>
          <div><dt><i style={{ background: 'var(--series-2)' }} />Расходы</dt><dd>{shortMoney(expense, base)}</dd></div>
          <div><dt>Итог</dt><dd className={income - expense < 0 ? 'error' : 'plus'}>{signed(income - expense, base)}</dd></div>
        </dl>
        <MonthChart months={months} base={base} selected={selected} onSelect={(i) => setPicked(months[i])}
          series={[
            { name: 'Доходы', color: 'var(--series-3)', values: flow.income },
            { name: 'Расходы', color: 'var(--series-2)', values: flow.expense },
          ]} />
      </section>
    </>
  )
}
