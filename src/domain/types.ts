export type Currency = string
/** 'YYYY-MM-DD' */
export type IsoDate = string
/** 'YYYY-MM' */
export type Month = string

/** Вид счёта: по нему счета собраны в группы. property — имущество: лежит по уплаченной сумме, без прибыли и налога. */
export type AccountGroup = 'bank' | 'cash' | 'invest' | 'property' | 'loan' | 'debt'

export interface Account {
  id: string
  name: string
  currencies: Currency[]
  /** Начальные остатки по валютам, в минимальных единицах. */
  opening: Record<Currency, number>
  order: number
  archived: boolean
  /** Для инвестиций: налог с прибыли при выводе, в процентах. */
  tax?: number
  /** Входит ли в общий баланс; задан, только если выбрано не так, как принято для этого вида. */
  inBalance?: boolean
  /** С какого дня счёт участвует в истории баланса; у старых счетов не задан. */
  openingDate?: IsoDate
  /** Кредитная карта: остаток может быть меньше нуля, предупреждать не нужно. */
  credit?: boolean
  /** У старых счетов не задан, см. groupOf. */
  group?: AccountGroup
}

export interface Category {
  id: string
  name: string
  kind: 'expense' | 'income'
  order: number
  /** Бюджет, в который траты этой категории попадают сами. */
  budgetId?: string
  /** Ключ значка; без него берётся значок по названию. */
  icon?: string
}

export interface Budget {
  id: string
  name: string
  order: number
}

export interface Allocation {
  budgetId: string
  month: Month
  /** В основной валюте. */
  amount: number
}

/** Запланированная трата по категории на месяц, в основной валюте. */
export interface CategoryPlan {
  categoryId: string
  month: Month
  amount: number
}

export interface MonthPlan {
  month: Month
  /** Приблизительный доход, от которого составляется бюджет. */
  expectedIncome: number
  /** Общий бюджет расходов; не задан — равен сумме планов по категориям. */
  expenseLimit?: number
}

/** Движение по одной валюте счёта: минус — списание, плюс — зачисление. */
export interface Leg {
  accountId: string
  currency: Currency
  amount: number
}

/** Сколько из движения по счёту отложено на цель; минус — взято из неё. */
export interface GoalMark extends Leg {
  goalId: string
}

export interface Part {
  /** Пустая строка — без категории. */
  categoryId: string
  /** Не задан — бюджет берётся из категории; пустая строка — без бюджета. */
  budgetId?: string
  /** Сумма в валюте движения; у возврата отрицательная. */
  amount: number
  /** Та же часть в валюте чека, если она отличается от валюты счёта. */
  originalAmount?: number
  /** Как ввели, если валюта части не совпадает с валютой суммы. */
  entered?: { currency: Currency; amount: number }
  /** Та же часть в основной валюте на дату операции. */
  baseAmount: number
}

export interface Operation {
  id: string
  /** fix — новая сумма инвестиций или долга: не доход и не расход. Расход с зачислением на счёт — возврат, его части отрицательные. */
  kind: 'expense' | 'income' | 'transfer' | 'fix'
  date: IsoDate
  note: string
  legs: Leg[]
  /** Разбивка по категориям и бюджетам; у перевода и исправления пустая. */
  parts: Part[]
  /** Для целей, которые занимают часть счёта. */
  goals?: GoalMark[]
  /** Счёт-имущество, к которому относится расход или доход. На остаток этого счёта не влияет. */
  property?: string
  /** fix у инвестиций: исправлено, сколько вложено. Без пометки fix — оценка, сколько это стоит сейчас, см. isEstimate. */
  correction?: boolean
  /** Комиссия за этот перевод: правится и удаляется вместе с ним. */
  feeOf?: string
  /**
   * Какая часть комиссии взята изнутри перевода: «ушло 1000, зачислено 995». При обмене она может быть
   * и расходом со счёта зачисления: обменяли на 360 zł, 5 zł забрали. Нужно форме, на расчёты не влияет.
   */
  withheld?: number
  /** Сумма из чека, если покупка была в другой валюте. */
  original?: { currency: Currency; amount: number }
  /** Курс был не на дату операции (например, не было сети). */
  rateApprox: boolean
  createdAt: number
}

export interface RateTable {
  date: IsoDate
  base: Currency
  /** Сколько единиц валюты в одной единице base. */
  rates: Record<Currency, number>
  source: 'frankfurter' | 'currency-api'
}

/** Счёт, на котором копится цель. */
export interface GoalSource {
  accountId: string
  /** Цели принадлежит только часть счёта: saved и пометки в операциях (GoalMark). */
  part?: boolean
  /** У части счёта — отложено помимо пометок, в валюте цели; бывает и меньше нуля. */
  saved: number
}

export interface Goal {
  id: string
  name: string
  target: number
  currency: Currency
  /** Месяц, к которому нужно накопить. */
  deadline?: Month
  /** Прогресс — остаток этого счёта, у нескольких целей по очереди; без него берётся saved. */
  accountId?: string
  /** Цели принадлежит только часть счёта: saved и пометки в операциях (GoalMark). */
  part?: boolean
  /** У части счёта — отложено помимо пометок, поэтому бывает и меньше нуля. */
  saved: number
  /** Остальные счета цели; первый — в accountId, part и saved. */
  more?: GoalSource[]
  /** Показывать прогресс по текущей стоимости инвестиций, а не по вложенному. */
  ahead?: boolean
  order: number
}
