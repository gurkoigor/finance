// Значки Phosphor (MIT) из npm: попадают в сборку, из сети во время работы ничего не грузится.
import {
  AirplaneTiltIcon, BarbellIcon, BookOpenIcon, BriefcaseIcon, CarIcon, CoinsIcon, CpuIcon, DeviceMobileIcon,
  FileTextIcon, FirstAidKitIcon, ForkKnifeIcon, GiftIcon, HeartIcon, HouseIcon, InfinityIcon, MusicNotesIcon, PackageIcon,
  PawPrintIcon, PercentIcon, ScalesIcon, ShoppingCartIcon, TicketIcon, TShirtIcon,
  UserIcon, UsersIcon, WalletIcon, WrenchIcon, type Icon,
} from '@phosphor-icons/react'
import type { Category } from '../../domain/types'

/** Траты без категории — обычная статья: всё, что не выделено в крупные. */
export const REST = 'Прочее'

export const ICONS: Record<string, Icon> = {
  none: InfinityIcon, cart: ShoppingCartIcon, home: HouseIcon, car: CarIcon, health: FirstAidKitIcon,
  tax: ScalesIcon, box: PackageIcon, wallet: WalletIcon, coins: CoinsIcon, book: BookOpenIcon,
  plane: AirplaneTiltIcon, doc: FileTextIcon, shirt: TShirtIcon, food: ForkKnifeIcon, chip: CpuIcon,
  gift: GiftIcon, pet: PawPrintIcon, heart: HeartIcon, ticket: TicketIcon, person: UserIcon,
  percent: PercentIcon, sport: BarbellIcon, family: UsersIcon, phone: DeviceMobileIcon, work: BriefcaseIcon,
  repair: WrenchIcon, music: MusicNotesIcon,
}

/** Как значок назовёт экранный диктор. */
export const ICON_NAMES: Record<string, string> = {
  cart: 'корзина', home: 'дом', car: 'машина', health: 'аптечка', tax: 'весы', box: 'коробка', wallet: 'кошелёк',
  coins: 'монеты', book: 'книга', plane: 'самолёт', doc: 'документ', shirt: 'футболка', food: 'вилка и нож', chip: 'микросхема',
  gift: 'подарок', pet: 'лапа', heart: 'сердце', ticket: 'билет', person: 'человек', percent: 'процент', sport: 'гантель',
  family: 'люди', phone: 'телефон', work: 'портфель', repair: 'гаечный ключ', music: 'ноты',
}

/** Значки стандартных категорий, у которых значок не выбран. */
const BY_NAME: Record<string, string> = {
  Продукты: 'cart', Жильё: 'home', Транспорт: 'car', Здоровье: 'health', Налоги: 'tax',
  Зарплата: 'wallet', 'Прочий доход': 'coins',
}

export const iconOf = (category?: Category): string =>
  !category ? 'none' : (category.icon ?? BY_NAME[category.name] ?? 'box')

/** Цвет плитки по значку: категория узнаётся раньше, чем прочитано название. «Прочее» и корректировки остаются серыми. */
const HUES: Record<string, string> = {
  cart: 'orange', food: 'orange', home: 'teal', repair: 'teal', car: 'indigo', chip: 'indigo', phone: 'indigo', plane: 'blue',
  family: 'blue', doc: 'blue', health: 'pink', heart: 'pink', shirt: 'pink', gift: 'pink', tax: 'purple', ticket: 'purple',
  music: 'purple', wallet: 'green', coins: 'green', sport: 'green', box: 'yellow', book: 'yellow', pet: 'yellow', work: 'yellow',
  person: 'teal',
}

/** Знаки без замкнутой формы в заливке превращаются в квадрат, поэтому они жирным контуром. */
const BOLD = new Set(['none', 'percent'])

export function CategoryIcon({ name }: { name: string }) {
  const Glyph = ICONS[name] ?? PackageIcon
  return <Glyph className="glyph" weight={BOLD.has(name) ? 'bold' : 'fill'} data-hue={HUES[name]} aria-hidden="true" />
}
