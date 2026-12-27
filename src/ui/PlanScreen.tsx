import { useState, type ComponentProps } from 'react'
import { BudgetsScreen } from './BudgetsScreen'
import { GoalsScreen } from './Goals'

type Props = ComponentProps<typeof BudgetsScreen> & ComponentProps<typeof GoalsScreen>

/** Планы на будущее: бюджет месяца и накопительные цели. */
export function PlanScreen(props: Props) {
  const [view, setView] = useState<'budget' | 'goals'>(sessionStorage.getItem('plan-view') === 'goals' ? 'goals' : 'budget')
  const open = (next: typeof view) => {
    sessionStorage.setItem('plan-view', next)
    setView(next)
  }

  return (
    <>
      <div className="segmented" role="group" aria-label="Раздел">
        <button type="button" aria-pressed={view === 'budget'} onClick={() => open('budget')}>Бюджет</button>
        <button type="button" aria-pressed={view === 'goals'} onClick={() => open('goals')}>Цели</button>
      </div>
      {view === 'budget' ? <BudgetsScreen {...props} /> : <GoalsScreen {...props} />}
    </>
  )
}
