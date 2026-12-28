import { CarIcon, CreditCardIcon, DiamondIcon, HandCoinsIcon, HouseIcon, MoneyWavyIcon, ScalesIcon, type Icon } from '@phosphor-icons/react'
import { ACCOUNT_GROUPS } from '../../domain/accountGroups'
import type { AccountGroup } from '../../domain/types'
import { useBackClose } from '../shared/useBackClose'

/** Как вид счёта называется на экране и что спрашивает форма. */
export const GROUPS: Record<AccountGroup, { title: string; icon: Icon; example: string; amount: string }> = {
  bank: { title: 'Банковские счета', icon: CreditCardIcon, example: 'Monobank', amount: 'Валюты и начальный остаток' },
  cash: { title: 'Наличные', icon: MoneyWavyIcon, example: 'Кошелёк', amount: 'Валюты и начальный остаток' },
  property: { title: 'Недвижимость', icon: HouseIcon, example: 'Квартира', amount: 'Сколько стоит' },
  vehicle: { title: 'Транспорт', icon: CarIcon, example: 'Машина', amount: 'Сколько стоит' },
  other: { title: 'Другие активы', icon: DiamondIcon, example: 'Акции', amount: 'Сколько стоит' },
  loan: { title: 'Кредиты и ипотека', icon: ScalesIcon, example: 'Ипотека', amount: 'Сколько осталось выплатить' },
  debt: { title: 'Долги', icon: HandCoinsIcon, example: 'Долг Андрея', amount: 'Сумма долга' },
}

export function GroupIcon({ group }: { group: AccountGroup }) {
  const { icon: Glyph } = GROUPS[group]
  return <Glyph className="glyph" weight="fill" aria-hidden="true" />
}

/** Выбор вида счёта плитками, выезжает снизу. */
export function GroupPicker({ value, onPick, onClose }: { value?: AccountGroup; onPick: (group: AccountGroup) => void; onClose: () => void }) {
  useBackClose(onClose)
  return (
    <div className="picker group-picker" role="dialog" aria-label="Вид счёта" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="group-sheet">
        <strong>{value ? 'Вид счёта' : 'Что добавить?'}</strong>
        <div className="group-tiles">
          {ACCOUNT_GROUPS.map((g) => (
            <button type="button" key={g} aria-pressed={g === value} onClick={() => onPick(g)}>
              <GroupIcon group={g} />
              {GROUPS[g].title}
            </button>
          ))}
        </div>
        <button type="button" className="quiet" onClick={onClose}>Отмена</button>
      </div>
    </div>
  )
}
