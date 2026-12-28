import { BackspaceIcon, CheckIcon } from '@phosphor-icons/react'

const KEYS = ['+', '1', '2', '3', '−', '4', '5', '6', '×', '7', '8', '9', '÷', ',', '0', '=']
const NAMES: Record<string, string> = { '+': 'Плюс', '−': 'Минус', '×': 'Умножить', '÷': 'Разделить на', '=': 'Посчитать', ',': 'Запятая' }

/** Дописывает клавишу к выражению, не давая поставить два знака или две запятые подряд. */
function press(text: string, key: string): string {
  if (key === '⌫') return text.slice(0, -1)
  if (key === ',') return /,\d*$/.test(text) ? text : /\d$/.test(text) ? `${text},` : `${text}0,`
  if (/[+−×÷]/.test(key)) return text ? text.replace(/[+−×÷,]$/, '') + key : text
  return text + key
}

/** Клавиатура суммы. Выезжает снизу; ✓ принимает сумму и прячет её. */
export function Keypad({ open, fresh = false, value, onChange, onEquals, onAccept }: {
  open: boolean
  /** Старая сумма выделена: цифра начинает новую, знак продолжает считать от старой. */
  fresh?: boolean
  value: string
  onChange: (value: string) => void
  onEquals: () => void
  onAccept: () => void
}) {
  const type = (key: string) => onChange(press(fresh && !/[+−×÷]/.test(key) ? '' : value, key))

  return (
    <div className="keypad-sheet" data-open={open} inert={!open}>
      <div className="keypad-clip">
        {/* Нажатие не должно уводить фокус с поля суммы. */}
        <div className="keypad" onPointerDown={(e) => e.preventDefault()}>
          {KEYS.map((key) => (
            <button type="button" key={key} aria-label={NAMES[key]} className={/[+−×÷=]/.test(key) ? 'op' : undefined}
              onClick={() => (key === '=' ? onEquals() : type(key))}>{key}</button>
          ))}
          <button type="button" className="erase" aria-label="Стереть" onClick={() => type('⌫')}>
            <BackspaceIcon className="glyph" weight="bold" />
          </button>
          <button type="button" className="accept" aria-label="Принять сумму" onClick={onAccept}>
            <CheckIcon className="glyph" weight="bold" />
          </button>
        </div>
      </div>
    </div>
  )
}
