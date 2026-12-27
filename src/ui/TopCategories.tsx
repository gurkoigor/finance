import { ChartDonutIcon } from '@phosphor-icons/react'
import { formatAmount } from '../domain/money'
import type { Category } from '../domain/types'

interface Props {
  title: string
  top: { categoryId: string; amount: number }[]
  rest: number
  categories: Category[]
  base: string
}

export function TopCategories({ title, top, rest, categories, base }: Props) {
  const slices = [
    ...top.map((t, i) => ({
      name: categories.find((c) => c.id === t.categoryId)?.name ?? 'Без категории',
      amount: t.amount,
      color: `var(--series-${i + 1})`,
    })),
    ...(rest > 0 ? [{ name: 'Остальные', amount: rest, color: 'var(--muted)' }] : []),
  ]
  const total = slices.reduce((sum, s) => sum + s.amount, 0)
  const [value, currency] = formatAmount(total, base).split(/\u00a0(?=[A-Z])/)
  let offset = 0

  return (
    <section className="card widget">
      <h2 className="title"><ChartDonutIcon className="glyph" weight="bold" />{title}</h2>
      {total === 0 ? (
        <p className="muted">В этом месяце расходов пока нет.</p>
      ) : (
        <div className="donut">
          <figure>
            <svg viewBox="0 0 120 120" role="img" aria-label={`Всего расходов ${formatAmount(total, base)}`}>
              {slices.map((s) => {
                const length = (s.amount / total) * 100
                const start = offset
                offset += length
                return (
                  <circle key={s.name} cx="60" cy="60" r="52" pathLength="100" stroke={s.color}
                    // Зазор между долями цвета фона, чтобы соседние не сливались.
                    strokeDasharray={`${slices.length > 1 ? Math.max(0.5, length - 0.8) : 100} 100`}
                    strokeDashoffset={-start} transform="rotate(-90 60 60)">
                    <title>{`${s.name}: ${formatAmount(s.amount, base)}`}</title>
                  </circle>
                )
              })}
            </svg>
            <figcaption><strong>{value}</strong><span>{currency}</span></figcaption>
          </figure>
          <ul>
            {slices.map((s) => (
              <li key={s.name}>
                <i style={{ background: s.color }} />
                <span>{s.name}<small>{formatAmount(s.amount, base)}</small></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
