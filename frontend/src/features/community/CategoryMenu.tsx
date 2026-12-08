import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../icons'
import type { PostSection } from '../../types'
import { SECTIONS, sectionName } from './labels'

/** The category picker left of the tabs, like Discourse's: a button showing the category
 * (or "All categories") that opens a menu of them. Escape or a click outside closes it. */
export default function CategoryMenu({
  value,
  onChange,
}: {
  value: PostSection | null // null: all categories
  onChange: (next: PostSection | null) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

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

  function choose(next: PostSection | null) {
    setOpen(false)
    onChange(next)
  }

  const options: { id: PostSection | null; label: string }[] = [
    { id: null, label: 'All categories' },
    ...SECTIONS.map((s) => ({ id: s.id, label: s.label })),
  ]
  return (
    <div className="community-category-menu" ref={ref}>
      <button
        type="button"
        className="community-category-button"
        aria-label={`Category: ${value ? sectionName(value) : 'All categories'}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {value && <span className={`community-swatch cat-${value}`} aria-hidden="true" />}
        {value ? sectionName(value) : 'All categories'}
        <Icon name="chevron" size={16} />
      </button>
      {open && (
        <div className="community-category-list" role="menu" aria-label="Categories">
          {options.map((o) => (
            <button
              key={o.id ?? 'all'}
              type="button"
              role="menuitemradio"
              aria-checked={value === o.id}
              onClick={() => choose(o.id)}
            >
              {o.id ? <span className={`community-swatch cat-${o.id}`} aria-hidden="true" /> : <span className="community-swatch-none" aria-hidden="true" />}
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
