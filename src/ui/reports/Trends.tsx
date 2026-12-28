import { ChartLineUpIcon, TrendDownIcon, TrendUpIcon } from '@phosphor-icons/react'
import { Fragment, useState } from 'react'
import { balanceHistory, flowHistory, lastMonths, periodMonths, PERIODS, type Period } from '../../domain/history'
import { selectOperations } from '../../domain/period'
import type { ManualRates } from '../../domain/rates'
import type { Account, Category, Month, Operation, RateTable } from '../../domain/types'
import { formatMonth, thisMonth } from '../shared/dates'
import { InfoButton } from '../shared/InfoButton'
import { MonthChart } from './MonthChart'
import { accountFilter, categoryFilter, MultiFilter, restFilter } from './MultiFilter'
import { shortMoney } from '../shared/shortMoney'
import { useMonthRates } from '../shared/useMonthRates'

interface Props {
  accounts: Account[]
  categories: Category[]
  operations: Operation[]
  base: string
  rates?: RateTable
  manual: ManualRates
}

const percent = (share: number) =>
  share.toLocaleString('ru-RU', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })

const sum = (values: (number | null)[]) => values.reduce<number>((total, v) => total + (v ?? 0), 0)

const signed = (amount: number, base: string) => `${amount > 0 ? '+' : ''}${shortMoney(amount, base)}`

/** Отчёт по месяцам: капитал (как растёт баланс) или динамика (сколько приходит и уходит). */
export function Trends({ view, accounts, categories, operations, base, rates, manual }: Props & { view: 'balance' | 'flow' }) {
  const [period, setPeriod] = useState<Period>('6')
  const [accountIds, setAccountIds] = useState<string[] | null>(null)
  const [categoryIds, setCategoryIds] = useState<string[] | null>(null)
  const [picked, setPicked] = useState<Month | null>(null)
  const months = periodMonths(period, thisMonth(), operations)
  const selected = picked && months.includes(picked) ? months.indexOf(picked) : months.length - 1
  const month = months[selected]

  // Капитал — всё, что есть, вместе с инвестициями и долгами. Архивные счета тоже: раньше на них были деньги.
  const chosen = accounts.filter((a) => !accountIds || accountIds.includes(a.id))
  // Месяц перед окном нужен, чтобы посчитать изменение за первый из них.
  const history = [lastMonths(months[0], 2)[0], ...months]
  const { ratesFor, loading } = useMonthRates(history, [base, ...chosen.flatMap((a) => a.currencies)], manual, rates)
  const points = balanceHistory({
    accounts: chosen, allAccounts: accounts, operations, base, months, ratesFor,
  })
  const balance = points.map((p) => p.balance)
  const flow = flowHistory(selectOperations(operations, { accounts: accountIds, categories: categoryIds }), months)

  const { balance: now, noRate, change } = points[selected]
  const before = now !== null && change ? now - change.total : null
  /** Рост к прошлому месяцу; без процента, если тогда было не больше нуля. */
  const growth = (total: number, from: number) => `${signed(total, base)}${from > 0 ? ` (${percent(total / from)})` : ''}`
  const known = balance.filter((b): b is number => b !== null)
  const parts: [string, number][] = change ? [
    ['Доходы − расходы', change.flow],
    ['Курсовая разница', change.exchange],
    ['Изменение стоимости', change.fixes],
    ['Новые счета', change.opening],
    // Бывает, только когда выбраны не все счета: деньги не потрачены, а лежат на другом счёте.
    [change.transfers < 0 ? 'Переведено на другие счета' : 'Пришло с других счетов', change.transfers],
  ] : []
  const income = flow.income[selected] ?? 0
  const expense = flow.expense[selected] ?? 0
  const hasFlow = flow.income.some((value) => value !== null) || flow.expense.some((value) => value !== null)

  return (
    <>
    <section className="card widget">
      {view === 'balance' && (
        <div className="head">
          <p className="muted">Сколько было на счетах</p>
          <InfoButton title="Баланс по месяцам">
            <p>Карты, наличные и инвестиции за вычетом долгов. В общий баланс на главной входят только счета, у которых это включено, обычно карты и наличные.</p>
            <p>Остатки на конец месяца по курсу на этот день, текущий месяц — по сегодняшнему.</p>
            <p>Доходы и расходы — по курсу на дату операции. Курсовая разница — то, что изменилось из-за курса, включая разницу при обмене валют.</p>
          </InfoButton>
        </div>
      )}
      <div className="segmented periods" role="group" aria-label="Период">
        {(Object.keys(PERIODS) as Period[]).map((key) => (
          <button key={key} type="button" aria-pressed={key === period} onClick={() => setPeriod(key)}>{PERIODS[key]}</button>
        ))}
      </div>
      <div className="filters">
        {view === 'balance' ? (
          <MultiFilter title="Счета" all="Все счета" groups={accountFilter(accounts)}
            value={accountIds} onChange={setAccountIds} />
        ) : (
          <>
            <MultiFilter title="Счета" all="Все счета" groups={accountFilter(accounts)} value={accountIds} onChange={setAccountIds} />
            <MultiFilter title="Категории" all="Все категории" value={categoryIds} onChange={setCategoryIds}
              groups={[{ title: 'Без категории', items: [restFilter] }, categoryFilter(categories, 'expense'), categoryFilter(categories, 'income')]
                .filter((g) => g.items.length)} />
          </>
        )}
      </div>
      {view === 'balance' ? (
        <>
          <div>
            <p className="muted">{formatMonth(month)}</p>
            <p className="chart-value">{now === null ? (loading ? '…' : '—') : shortMoney(now, base)}</p>
            {!loading && noRate && <p className="muted">Нет курса на конец месяца. Он загрузится при подключении к сети.</p>}
            {change && (
              <p className={`delta ${change.total < 0 ? 'error' : 'plus'}`}>
                {change.total < 0 ? <TrendDownIcon className="glyph" weight="bold" /> : <TrendUpIcon className="glyph" weight="bold" />}
                {growth(change.total, before!)}
                <span className="muted"> за месяц</span>
              </p>
            )}
          </div>
          <MonthChart tall months={months} base={base} selected={selected} onSelect={(i) => setPicked(months[i])}
            series={[{ name: 'Капитал', color: 'var(--series-3)', values: balance }]} />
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
        </>
      ) : !hasFlow ? (
        <div className="empty-report">
          <span className="empty-art" aria-hidden="true"><ChartLineUpIcon weight="duotone" /></span>
          <h2>Пока нет операций</h2>
          <p className="muted">{accountIds || categoryIds ? 'По выбранным счетам и категориям за этот период ничего нет.' : 'Добавьте доход или расход — динамика появится здесь.'}</p>
        </div>
      ) : (
        <>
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
        </>
      )}
    </section>
    {(view === 'balance' || hasFlow) && <ul className="card history">
      {view === 'flow' && months.length > 1 && (
        <li>
          <span>
            Всего за период
            <small className="muted">{shortMoney(sum(flow.income), base)} − {shortMoney(sum(flow.expense), base)}</small>
          </span>
          <strong className={sum(flow.income) < sum(flow.expense) ? 'error' : 'plus'}>
            {signed(sum(flow.income) - sum(flow.expense), base)}
          </strong>
        </li>
      )}
      {view === 'balance' && known.length > 1 && (
        <li>
          <span>
            Рост за период
            <small className="muted">{shortMoney(known[0], base)} → {shortMoney(known.at(-1)!, base)}</small>
            {known[0] > 0 && <small className="muted">{percent(known.at(-1)! / known[0] - 1)}</small>}
          </span>
          <strong className={known.at(-1)! < known[0] ? 'error' : 'plus'}>{signed(known.at(-1)! - known[0], base)}</strong>
        </li>
      )}
      {months.map((m, i) => {
        const net = (flow.income[i] ?? 0) - (flow.expense[i] ?? 0)
        return (
          <li key={m}>
            <span>
              {formatMonth(m)}
              {view === 'flow' ? (
                <small className="muted">
                  {shortMoney(flow.income[i] ?? 0, base)} − {shortMoney(flow.expense[i] ?? 0, base)}
                </small>
              ) : points[i].change && (
                <small className={points[i].change!.total < 0 ? 'error' : 'plus'}>
                  {growth(points[i].change!.total, balance[i]! - points[i].change!.total)}
                </small>
              )}
            </span>
            {view === 'flow'
              ? <strong className={net < 0 ? 'error' : undefined}>{signed(net, base)}</strong>
              : <strong>{balance[i] === null ? '—' : shortMoney(balance[i]!, base)}</strong>}
          </li>
        )
      }).reverse()}
    </ul>}
    </>
  )
}
