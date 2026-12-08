import { useEffect, useState, type FormEvent } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { PostSection, PostSummary } from '../../types'
import Avatar from './Avatar'
import { SECTIONS, ago, compact } from './labels'

const PAGE = 20

const SORTS: { id: api.PostFilters['sort']; label: string }[] = [
  { id: 'latest', label: 'Latest' },
  { id: 'new', label: 'New' },
  { id: 'top', label: 'Top' },
]

/** A colored square and the section's name. */
export function Category({ section, label }: { section: PostSection; label: string }) {
  return (
    <span className="community-category">
      <span className={`community-swatch cat-${section}`} aria-hidden="true" />
      {label}
    </span>
  )
}

/** One section's topics as a forum list: section tabs, Latest / New / Top, search, and a
 * table with each topic's participants, replies, views and last activity. New topic
 * posts in the section that's open. Filters live in the parent so they survive opening
 * a topic. Signed in, Unread and My topics list your own topics across sections, and each
 * row marks what's new (a dot), how many replies you haven't read (a number), and what
 * you've read (greyed). */
export default function PostList({
  filters,
  onFilters,
  version,
  onOpen,
  onNew,
  onReports,
  onView,
  unread = 0,
}: {
  filters: api.PostFilters
  onFilters: (next: api.PostFilters) => void
  version: number // bumped when posts change, to load the list again
  onOpen: (id: number) => void
  onNew: () => void
  onReports?: () => void // moderators only: the reports queue
  onView: (view: api.PostFilters['view']) => void // Unread / My topics (may ask to sign in)
  unread?: number // your topics with unread replies, for the Unread button
}) {
  // Loaded pages, for the filters they were loaded with; anything else is still loading.
  const key = JSON.stringify({ filters, version })
  const [loaded, setLoaded] = useState<{ key: string; items: PostSummary[]; total: number } | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [draft, setDraft] = useState(filters.q)

  useEffect(() => {
    let live = true
    api
      .listPosts(filters, 0, PAGE)
      .then((page) => live && setLoaded({ key, items: page.items, total: page.total }))
      .catch((e) => live && setError({ key, message: `Couldn't load topics: ${String(e)}` }))
    return () => {
      live = false
    }
    // `key` stands for filters and version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const current = loaded?.key === key ? loaded : null
  const failed = error?.key === key ? error.message : ''

  async function loadMore() {
    if (!current) return
    setLoadingMore(true)
    try {
      const page = await api.listPosts(filters, current.items.length, PAGE)
      setLoaded({ key, items: [...current.items, ...page.items], total: page.total })
    } catch (e) {
      setError({ key, message: `Couldn't load more: ${String(e)}` })
    } finally {
      setLoadingMore(false)
    }
  }

  function search(e: FormEvent) {
    e.preventDefault()
    onFilters({ ...filters, q: draft })
  }

  return (
    <>
      <div className="page-head">
        <h1>Community</h1>
      </div>

      <nav className="community-sections" aria-label="Sections">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={!filters.view && filters.section === s.id ? 'page' : undefined}
            onClick={() => onFilters({ ...filters, section: s.id, view: undefined })}
          >
            <span className={`community-swatch cat-${s.id}`} aria-hidden="true" />
            {s.label}
          </button>
        ))}
        <span className="community-sections-gap" aria-hidden="true" />
        <button type="button" aria-current={filters.view === 'unread' ? 'page' : undefined} onClick={() => onView('unread')}>
          Unread
          {unread > 0 && <span className="community-count">{unread}</span>}
        </button>
        <button type="button" aria-current={filters.view === 'mine' ? 'page' : undefined} onClick={() => onView('mine')}>
          My topics
        </button>
      </nav>

      <div className="community-toolbar">
        <div className="community-sorts" role="group" aria-label="Sort topics">
          {SORTS.map((s) => (
            <button key={s.id} type="button" aria-pressed={filters.sort === s.id} onClick={() => onFilters({ ...filters, sort: s.id })}>
              {s.label}
            </button>
          ))}
        </div>
        <form className="community-search" onSubmit={search} role="search">
          <Icon name="search" size={18} />
          <label className="visually-hidden" htmlFor="community-search">
            Search topics
          </label>
          <input
            id="community-search"
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Search topics"
          />
        </form>
        {onReports && (
          <button type="button" className="btn-outline community-reports" onClick={onReports}>
            Reports
          </button>
        )}
        <button type="button" className={`btn-filled${onReports ? '' : ' community-new'}`} onClick={onNew}>
          <Icon name="edit" size={16} />
          New topic
        </button>
      </div>

      {failed && (
        <p className="error" role="alert">
          {failed}
        </p>
      )}
      {!current && !failed && <p className="empty">Loading topics…</p>}
      {current && current.items.length === 0 && (
        <p className="empty">
          {filters.view === 'unread'
            ? 'No unread replies. Replies to topics you wrote or replied to show up here.'
            : filters.view === 'mine'
              ? "You haven't posted or replied yet."
              : 'No topics here yet. Start one with New topic.'}
        </p>
      )}

      {current && current.items.length > 0 && (
        <>
          <table className="community-table" aria-label="Topics">
            <thead>
              <tr>
                <th scope="col">Topic</th>
                <th scope="col" className="col-users">
                  <span className="visually-hidden">Participants</span>
                </th>
                <th scope="col" className="col-num">Replies</th>
                <th scope="col" className="col-num col-views">Views</th>
                <th scope="col" className="col-num">Activity</th>
              </tr>
            </thead>
            <tbody>
              {current.items.map((p) => (
                <tr key={p.id} className={p.pinned ? 'pinned' : undefined}>
                  <td>
                    <button
                      type="button"
                      className={`community-topic${p.read && !p.unread ? ' read' : ''}`}
                      onClick={() => onOpen(p.id)}
                    >
                      {p.new && <span className="community-new-dot" aria-label="New" title="New: you haven't opened it" />}
                      {p.pinned && (
                        <span className="community-pin" aria-label="Pinned">
                          <Icon name="pin" size={15} />
                        </span>
                      )}
                      {p.title}
                    </button>
                    {!!p.unread && (
                      <span className="community-count" title={`${p.unread} new ${p.unread === 1 ? 'reply' : 'replies'}`}>
                        {p.unread}
                        <span className="visually-hidden"> new {p.unread === 1 ? 'reply' : 'replies'}</span>
                      </span>
                    )}
                    <span className="community-topic-meta">{p.author}</span>
                    {p.pinned && p.excerpt && <span className="community-excerpt">{p.excerpt}</span>}
                  </td>
                  <td className="col-users">
                    <span className="community-avatars">
                      {p.participants.map((name, i) => (
                        <Avatar key={`${name}-${i}`} name={name} />
                      ))}
                    </span>
                  </td>
                  <td className="col-num">{compact(p.comments)}</td>
                  <td className={`col-num col-views${p.views >= 1000 ? ' hot' : ''}`}>{compact(p.views)}</td>
                  <td className="col-num col-activity" title={new Date(p.last_activity_at).toLocaleString()}>
                    {ago(p.last_activity_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {current.items.length < current.total && (
            <button type="button" className="btn-outline community-more" onClick={() => void loadMore()} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Show more'}
            </button>
          )}
        </>
      )}
    </>
  )
}
