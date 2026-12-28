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

/** Значки стандартных категорий, у которых значок не выбран. */
const BY_NAME: Record<string, string> = {
  Продукты: 'cart', Жильё: 'home', Транспорт: 'car', Здоровье: 'health', Налоги: 'tax',
  Зарплата: 'wallet', 'Прочий доход': 'coins',
}

export const iconOf = (category?: Category): string =>
  !category ? 'none' : (category.icon ?? BY_NAME[category.name] ?? 'box')

/** Знаки без замкнутой формы в заливке превращаются в квадрат, поэтому они жирным контуром. */
const BOLD = new Set(['none', 'percent'])

export function CategoryIcon({ name }: { name: string }) {
  const Glyph = ICONS[name] ?? PackageIcon
  return <Glyph className="glyph" weight={BOLD.has(name) ? 'bold' : 'fill'} aria-hidden="true" />
}
