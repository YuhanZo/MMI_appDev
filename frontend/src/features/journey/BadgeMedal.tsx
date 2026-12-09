import { EMBLEMS } from './badgeEmblems'
import './badges.css'

/** A badge's round medal: gold with its emblem once earned, a dashed "?" until then. */
export default function BadgeMedal({ emblem, earned, size = 'large' }: { emblem: keyof typeof EMBLEMS; earned: boolean; size?: 'large' | 'small' }) {
  return (
    <span className={`badge-medal ${size}${earned ? '' : ' locked'}`} aria-hidden="true">
      {earned ? <svg viewBox="0 0 32 32">{EMBLEMS[emblem]}</svg> : <span className="badge-medal-unknown">?</span>}
    </span>
  )
}
