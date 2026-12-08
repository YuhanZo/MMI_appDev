import { useEffect, useRef, useState } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { JourneyMonth } from '../../types'
import { dayKey } from '../profile/practiceActivity'
import '../profile/album.css'
import './checkin.css'

/** Days checked in within one month that each light a mark. */
const MONTH_MARKS = [5, 10, 15, 20, 25]
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const monthKey = (day: string) => day.slice(0, 7)

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const monthName = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

type Loaded = { month: string; data: JourneyMonth | null; error: string }

/**
 * The Daily Check-in, from the top bar: a calendar stamp that carries a gold dot until
 * today is checked in, and opens this month's calendar. One tap a day, counted by month;
 * counts only grow, and a missed day costs nothing. Days with practice interviews carry
 * a small dot. Escape or a click outside closes it.
 */
export default function CheckInMenu() {
  const [today] = useState(() => dayKey(new Date())) // fixed while the page is open
  const thisMonth = monthKey(today)
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(thisMonth)
  const [opened, setOpened] = useState(0) // bumped on each opening, so the calendar loads afresh
  // What was loaded, for which month: a month still loading shows nothing yet.
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [todayDone, setTodayDone] = useState<boolean | null>(null) // null until known
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [stamped, setStamped] = useState<string | null>(null) // the day just checked in, for its stamp animation
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    api
      .getJourneyMonth(month)
      .then((m) => {
        if (cancelled) return
        setLoaded({ month, data: m, error: '' })
        if (month === thisMonth) setTodayDone(m.days.some((d) => d.day === today && d.checked_in))
      })
      .catch(() => !cancelled && setLoaded({ month, data: null, error: "Couldn't load your check-ins." }))
    return () => {
      cancelled = true
    }
  }, [month, opened, thisMonth, today])

  useEffect(() => {
    if (!open) return
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function toggle() {
    if (!open) {
      setMonth(thisMonth)
      setOpened((n) => n + 1)
      setError('')
      setStamped(null)
    }
    setOpen(!open)
  }

  const current = loaded?.month === month ? loaded : null
  const data = current?.data ?? null
  const isThisMonth = month === thisMonth

  async function checkInToday() {
    setBusy(true)
    setError('')
    try {
      const result = await api.checkIn(today)
      const added = result.already_checked_in ? 0 : 1
      setLoaded(
        (l) =>
          l &&
          l.data && {
            ...l,
            data: {
              ...l.data,
              days: l.data.days.map((d) => (d.day === today ? { ...d, checked_in: true } : d)),
              checked_in: l.data.checked_in + added,
              total_checked_in: l.data.total_checked_in + added,
            },
          },
      )
      setTodayDone(true)
      setStamped(today)
    } catch {
      setError("Couldn't check in. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  // Blank cells before the 1st, so each date sits under its weekday.
  const lead = data ? new Date(`${data.days[0].day}T12:00:00`).getDay() : 0

  return (
    <div className="checkin-menu" ref={ref}>
      <button
        type="button"
        className="checkin-trigger"
        aria-label={todayDone === false ? 'Daily check-in, not checked in today' : 'Daily check-in'}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon name="calendar" size={22} />
        {todayDone === false && <span className="checkin-dot" aria-hidden="true" />}
      </button>

      {open && (
        <section className="checkin-panel album-skin" aria-label="Daily check-in">
          <div className="checkin-head">
            <h2>Daily Check-in</h2>
            <div className="checkin-month">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
                <Icon name="chevron" size={16} />
              </button>
              <span>{monthName(month)}</span>
              <button type="button" aria-label="Next month" disabled={isThisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
                <Icon name="chevron" size={16} />
              </button>
            </div>
          </div>

          {data === null ? (
            <p className="checkin-loading" role={current?.error ? 'alert' : undefined}>
              {current?.error || 'Loading your check-ins…'}
            </p>
          ) : (
            <>
              <p className="checkin-count">
                <b>{data.checked_in}</b> {data.checked_in === 1 ? 'day' : 'days'} this month
                <span aria-hidden="true"> · </span>
                <b>{data.total_checked_in}</b> in total
              </p>

              <div className="checkin-calendar">
                {WEEKDAYS.map((w, i) => (
                  <span key={`w${i}`} className="checkin-weekday" aria-hidden="true">
                    {w}
                  </span>
                ))}
                {Array.from({ length: lead }, (_, i) => (
                  <span key={`b${i}`} aria-hidden="true" />
                ))}
                {data.days.map((d) => {
                  const date = Number(d.day.slice(8))
                  const state = d.checked_in ? 'checked' : d.day === today ? 'today' : d.day > today ? 'future' : 'missed'
                  const label = `${monthName(month).split(' ')[0]} ${date}: ${d.checked_in ? 'checked in' : 'not checked in'}${
                    d.practice ? `, ${d.practice} practice ${d.practice === 1 ? 'interview' : 'interviews'}` : ''
                  }`
                  return (
                    <span key={d.day} className={`checkin-day ${state}${stamped === d.day ? ' stamped' : ''}`}>
                      <span className="checkin-date" aria-hidden="true">
                        {date}
                      </span>
                      <span className="visually-hidden">{label}</span>
                      {d.checked_in && (
                        <span className="checkin-stamp" aria-hidden="true">
                          ✦
                        </span>
                      )}
                      {d.practice > 0 && <span className="checkin-practice" aria-hidden="true" />}
                    </span>
                  )
                })}
              </div>

              <ol className="checkin-marks" aria-label="Monthly marks">
                {MONTH_MARKS.map((m) => (
                  <li key={m} className={data.checked_in >= m ? 'lit' : ''} aria-label={`${m} days${data.checked_in >= m ? ', reached' : ''}`}>
                    <span aria-hidden="true">✦</span>
                    {m}
                  </li>
                ))}
              </ol>

              {isThisMonth &&
                (todayDone ? (
                  <p className="checkin-done">
                    <Icon name="check" size={16} />
                    Checked in today
                  </p>
                ) : (
                  <button type="button" className="checkin-button" onClick={checkInToday} disabled={busy}>
                    {busy ? 'Checking in…' : 'Check in for today'}
                  </button>
                ))}
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
