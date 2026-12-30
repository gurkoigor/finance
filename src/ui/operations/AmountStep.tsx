import { ArrowLeftIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { evaluateAmount } from '../../domain/calc'
import { amountToInput, formatAmount } from '../../domain/money'
import { convertWith } from '../../domain/rates'
import type { RateTable } from '../../domain/types'
import { AmountField } from './AmountField'
import { Keypad } from './Keypad'
import { useBackClose } from '../shared/useBackClose'
import { useDateRates } from '../shared/useDateRates'

interface Props {
  title: string
  text: string
  currency: string
  currencies: string[]
  /** Валюта суммы операции и сколько в ней ещё не занято другими частями. */
  total: { currency: string; left: number }
  date: string
  rates?: RateTable
  /** exact — сколько это в валюте суммы, если человек решил сам, а не по курсу. */
  onAccept: (text: string, currency: string, exact?: number) => void
  onClose: () => void
}

/** Сумма одной части на весь экран — так же, как сумма всей операции. */
export function AmountStep({ title, currencies, total, date, onAccept, onClose, ...initial }: Props) {
  useBackClose(onClose)
  const [text, setText] = useState(initial.text)
  const [currency, setCurrency] = useState(initial.currency)
  // Старая сумма выделена: первая цифра заменяет её, стирать не нужно.
  const [fresh, setFresh] = useState(initial.text !== '')
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { rates, approx } = useDateRates(date, [currency, total.currency], initial.rates)
  const amount = evaluateAmount(text, currency)
  const converted = currency !== total.currency && amount ? convertWith(rates, amount, currency, total.currency) : null

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])

  const change = (value: string) => {
    setText(value)
    setFresh(false)
    setError('')
  }
  const equals = () => amount !== null && change(amountToInput(amount, currency))
  const accept = (exact?: number) => {
    if (text && amount === null) return setError('Проверьте сумму')
    onAccept(amount === null ? '' : amountToInput(amount, currency), currency, exact)
  }
  const foreign = currency !== total.currency
  const inTotal = foreign ? converted : amount
  const after = inTotal === null ? null : total.left - inTotal
  const hint = [
    converted !== null && `≈ ${formatAmount(converted, total.currency)}${approx ? ' по примерному курсу' : ''}`,
    after !== null && after > 0 && `остаток ${formatAmount(after, total.currency)}`,
  ].filter(Boolean).join(' · ')

  return (
    // Фокус здесь не должен открывать клавиатуру общей суммы под этим экраном.
    <div className="picker entry typing amount-step" role="dialog" aria-label={`Сумма: ${title}`} onFocus={(e) => e.stopPropagation()}>
      <header>
        <button type="button" aria-label="Назад" onClick={onClose}><ArrowLeftIcon className="glyph" weight="bold" /></button>
        <strong>{title}</strong>
      </header>
      <div className="entry-body operation-fields">
        <AmountField ref={input} text={text} amount={amount} fresh={fresh}
          currency={currency} currencies={currencies} currencyLabel="Валюта части"
          hint={hint}
          onText={change} onCurrency={(c) => { setCurrency(c); setError('') }}
          onPress={() => setFresh(false)} onEnter={() => accept()}>
          {after !== null && after < 0 && (
            <p className="error" role="status">Больше суммы на {formatAmount(-after, total.currency)}</p>
          )}
          {total.left > 0 && after !== 0 && (
            <button type="button" className="left" onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                // Банк посчитал по своему курсу: сумма в чужой валюте остаётся, а равна она всему остатку.
                if (foreign && amount) return accept(total.left)
                setCurrency(total.currency)
                change(amountToInput(total.left, total.currency))
              }}>
              {foreign && amount ? 'Это ровно' : 'Вся сумма:'} {formatAmount(total.left, total.currency)}
            </button>
          )}
        </AmountField>
      </div>
      <footer>
        {error && <p className="error" role="alert">{error}</p>}
        <Keypad open fresh={fresh} value={text} onChange={change} onEquals={equals} onAccept={() => accept()} />
      </footer>
    </div>
  )
}
