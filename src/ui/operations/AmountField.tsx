import type { CSSProperties, ReactNode, Ref } from 'react'
import { formatAmount } from '../../domain/money'

interface Props {
  ref: Ref<HTMLInputElement>
  text: string
  /** Посчитанное значение; null — ввод не читается как сумма. */
  amount: number | null
  currency: string
  /** Без списка валюта только показывается. */
  currencies?: string[]
  currencyLabel?: string
  /** Первая цифра заменит всё значение. */
  fresh?: boolean
  autoFocus?: boolean
  /** Пересчёт в другую валюту под суммой. */
  hint?: string | false
  onText: (text: string) => void
  onCurrency?: (currency: string) => void
  onPress: () => void
  /** Enter на обычной клавиатуре. Возвращает false, если нажатие нужно форме. */
  onEnter: () => boolean | void
  children?: ReactNode
}

const FOREIGN_KEYS = /[^\d.,+\-−×÷*/]/g

export const caretToEnd = (input: HTMLInputElement | null) => input?.setSelectionRange(input.value.length, input.value.length)

/** Крупная сумма с валютой: одинакова для всей операции и для её части. */
export function AmountField({
  ref, text, amount, currency, currencies, currencyLabel, fresh, autoFocus, hint, onText, onCurrency, onPress, onEnter, children,
}: Props) {
  return (
    <div className="hero-entry" style={{ '--length': Math.max(text.length, 4) } as CSSProperties}>
      <div className="row">
        <input ref={ref} className={`amount-input${fresh ? ' fresh' : ''}`} aria-label="Сумма" inputMode="none"
          autoFocus={autoFocus} autoComplete="off" placeholder="0,00" value={text}
          onClick={(e) => {
            onPress()
            // Клавиши дописывают в конец — курсор должен показывать туда же.
            caretToEnd(e.currentTarget)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter() !== false) e.preventDefault()
          }}
          onChange={(e) => onText(e.target.value.replace(FOREIGN_KEYS, ''))} />
        {currencies ? (
          <select className="currency" aria-label={currencyLabel} value={currency} onChange={(e) => onCurrency?.(e.target.value)}>
            {currencies.map((c) => <option key={c}>{c}</option>)}
          </select>
        ) : <strong>{currency}</strong>}
      </div>
      <div className="hint muted">
        {/[+−×÷]/.test(text.slice(1)) && amount !== null && <p>= {formatAmount(amount, currency)}</p>}
        {hint && <p>{hint}</p>}
      </div>
      {children}
    </div>
  )
}
