import { BackspaceIcon, FingerprintIcon, LockKeyIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PIN_LENGTH } from '../../lock/lock'

interface Props {
  title: string
  /** Ошибка или подсказка под точками. */
  note?: string
  disabled?: boolean
  onPin: (pin: string) => void
  onBiometrics?: () => void
  onCancel?: () => void
  children?: ReactNode
}

/** Ввод PIN на весь экран; после последней цифры проверяется сам. */
export function PinPad({ title, note, disabled, onPin, onBiometrics, onCancel, children }: Props) {
  const [pin, setPin] = useState('')
  const screen = useRef<HTMLDivElement>(null)

  const press = (key: string) => {
    if (disabled) return
    if (key === '⌫') return setPin(pin.slice(0, -1))
    const next = pin + key
    setPin(next.length < PIN_LENGTH ? next : '')
    if (next.length === PIN_LENGTH) onPin(next)
  }
  const latest = useRef(press)
  latest.current = press
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Замок может появиться поверх смены PIN: клавиши получает верхний.
      if (screen.current !== [...document.querySelectorAll('.lock')].at(-1)) return
      if (/^\d$/.test(e.key)) latest.current(e.key)
      else if (e.key === 'Backspace') latest.current('⌫')
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  return createPortal(
    <div className="lock" role="dialog" aria-modal="true" aria-label={title} ref={screen}>
      <div className="lock-top">
        <LockKeyIcon className="glyph" weight="fill" aria-hidden="true" />
        <strong>{title}</strong>
        <div className="pin-dots" role="img" aria-label={`Введено цифр: ${pin.length}`}>
          {Array.from({ length: PIN_LENGTH }, (_, i) => <i key={i} className={i < pin.length ? 'on' : undefined} />)}
        </div>
        <p role="status">{note}</p>
      </div>
      <div className="pin-keys">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((key) => (
          <button type="button" key={key} disabled={disabled} onClick={() => press(key)}>{key}</button>
        ))}
        {onBiometrics
          ? <button type="button" className="plain" aria-label="Отпечаток или лицо" onClick={onBiometrics}><FingerprintIcon className="glyph" /></button>
          : <span />}
        <button type="button" disabled={disabled} onClick={() => press('0')}>0</button>
        <button type="button" className="plain" aria-label="Стереть" onClick={() => press('⌫')}><BackspaceIcon className="glyph" /></button>
      </div>
      <div className="lock-foot">
        {children}
        {onCancel && <button type="button" onClick={onCancel}>Отмена</button>}
      </div>
    </div>,
    document.body,
  )
}
