export function today(): string {
  const now = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export const thisMonth = () => today().slice(0, 7)

/** Какая часть нынешнего месяца прошла, от 0 до 1. */
export function monthPassed(): number {
  const now = new Date()
  return now.getDate() / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
}

export const formatDate = (iso: string) => iso.split('-').reverse().join('.')

export function addMonths(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number)
  const total = year * 12 + (m - 1) + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']

export const formatMonth = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`

/** «Сегодня», «Вчера», «12 декабря»; год — только если не нынешний. */
export function dayTitle(iso: string): string {
  const now = today()
  const [year, month, day] = iso.split('-').map(Number)
  const days = (Date.parse(now) - Date.parse(iso)) / 86_400_000
  if (days === 0) return 'Сегодня'
  if (days === 1) return 'Вчера'
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU',
    { day: 'numeric', month: 'long', year: iso.slice(0, 4) === now.slice(0, 4) ? undefined : 'numeric' }).replace(' г.', '')
}
