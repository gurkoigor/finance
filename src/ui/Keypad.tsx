import { BackspaceIcon } from '@phosphor-icons/react'
const KEYS = ['+', '1', '2', '3', '−', '4', '5', '6', '×', '7', '8', '9', '÷', ',', '0', '⌫']
const NAMES: Record<string, string> = { '+': 'Плюс', '−': 'Минус', '×': 'Умножить', '÷': 'Разделить на', '⌫': 'Стереть', ',': 'Запятая' }

/** Дописывает клавишу к выражению, не давая поставить два знака или две запятые подряд. */
function press(text: string, key: string): string {
  if (key === '⌫') return text.slice(0, -1)
  if (key === ',') return /,\d*$/.test(text) ? text : /\d$/.test(text) ? `${text},` : `${text}0,`
  if (/[+−×÷]/.test(key)) return text ? text.replace(/[+−×÷,]$/, '') + key : text
  return text + key
}

export function Keypad({ value, onChange, onEquals }: {
  value: string
  onChange: (value: string) => void
  onEquals: () => void
}) {
  return (
    // Нажатие не должно уводить фокус с поля суммы.
    <div className="keypad" onPointerDown={(e) => e.preventDefault()}>
      {KEYS.map((key) => (
        <button type="button" key={key} aria-label={NAMES[key]} className={/[+−×÷]/.test(key) ? 'op' : undefined}
          onClick={() => onChange(press(value, key))}>{key === '⌫' ? <BackspaceIcon className="glyph" weight="bold" /> : key}</button>
      ))}
      <button type="button" className="op equals" aria-label="Посчитать" onClick={onEquals}>=</button>
    </div>
  )
}
