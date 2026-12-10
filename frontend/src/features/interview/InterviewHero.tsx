import { Icon } from '../../icons'
import type { InterviewMode } from '../../types'

export interface HeroStat {
  label: string // shown, e.g. "This week"
  name: string // for screen readers, e.g. "Completed this week"
  icon: 'check' | 'sparkle'
  value: string
  met?: boolean // a goal reached: shown in green
}

/** The slim pastel card at the top of an interview page: its name, and a few numbers in one line. */
export default function InterviewHero({ mode, stats }: { mode: InterviewMode; stats: HeroStat[] }) {
  return (
    <div className={`interview-hero ${mode}`}>
      <div>
        <h1>{mode === 'behavioral' ? 'Behavioral' : 'Technical'} Interview</h1>
      </div>
      <div className="interview-stats">
        {stats.map((s) => (
          <div key={s.label} className="interview-stat" aria-label={s.name}>
            <Icon name={s.icon} size={14} />
            <span>{s.label}</span>
            <strong className={s.met ? 'met' : undefined}>{s.value}</strong>
          </div>
        ))}
      </div>
    </div>
  )
}
