import { useEffect, useState, type FormEvent } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { CommunityStats, PostSection, PostSummary } from '../../types'
import Avatar from './Avatar'
import CategoryMenu from './CategoryMenu'
import { ago, compact, sectionName } from './labels'

const PAGE = 20

type Tab = 'latest' | 'hot' | 'featured' | 'unread' | 'mine'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// Replies and views turn more orange the busier a topic is, like Discourse's heat colors;
// the thresholds suit a small community.
const REPLY_HEAT = [10, 25, 50]
const VIEW_HEAT = [200, 500, 1000]
function heat(n: number, steps: number[]): string {
  const level = steps.filter((s) => n >= s).length
  return level ? ` heat-${level}` : ''
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'latest', label: 'Latest' },
  { id: 'hot', label: 'Hot' },
  { id: 'featured', label: 'Featured' },
  { id: 'unread', label: 'Unread' },
  { id: 'mine', label: 'My topics' },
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

/** The topics as a forum list, like Discourse: tabs for Latest, Hot, Unread and My topics;
 * category buttons (All, or one section); search; and a table with each topic's category,
 * participants, replies, views and last activity. New topic posts in the chosen category
 * (or asks for one under All). Filters live in the parent so they survive opening a topic.
 * Signed in, each row marks what's new (a dot), how many replies you haven't read (a
 * number) and what you've read (greyed); Unread and My topics are your own topics. */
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
  // The line under the title; asked again when posts change. Left out if it can't load.
  const [stats, setStats] = useState<CommunityStats | null>(null)
  useEffect(() => {
    let live = true
    api
      .communityStats()
      .then((s) => live && setStats(s))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [version])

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

  // Search is a button until opened (like Discourse's); it stays open while searching.
  const [searchOpen, setSearchOpen] = useState(false)
  const searching = searchOpen || filters.q !== ''
  function closeSearch() {
    setSearchOpen(false)
    setDraft('')
    if (filters.q) onFilters({ ...filters, q: '' })
  }

  const tab: Tab = filters.view ?? filters.sort
  function openTab(next: Tab) {
    if (next === 'unread' || next === 'mine') onView(next) // your own topics: needs an account
    else if (next === 'featured') onFilters({ ...filters, sort: 'latest', view: 'featured' })
    else onFilters({ ...filters, sort: next, view: undefined })
  }

  return (
    <>
      <div className="page-head">
        <h1>Community</h1>
        {stats && (
          <p className="community-stats">
            {plural(stats.topics, 'topic')} · {plural(stats.members, 'member')} · {stats.this_week} new this week
          </p>
        )}
      </div>

      <div className="community-toolbar-wrap">
        <div className="community-toolbar">
          <CategoryMenu value={filters.section} onChange={(section) => onFilters({ ...filters, section })} />
          <nav className="community-tabs" aria-label="Topic lists">
            {TABS.map((t) => (
              <button key={t.id} type="button" aria-current={tab === t.id ? 'page' : undefined} onClick={() => openTab(t.id)}>
                {t.label}
                {t.id === 'unread' && unread > 0 && <span className="community-count">{unread}</span>}
              </button>
            ))}
          </nav>
          <div className="community-actions">
            {searching ? (
              <form className="community-search" onSubmit={search} role="search">
                <Icon name="search" size={18} />
                <label className="visually-hidden" htmlFor="community-search">
                  Search topics
                </label>
                <input
                  id="community-search"
                  type="search"
                  value={draft}
                  autoFocus={!filters.q}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && closeSearch()}
                  placeholder="Search topics"
                />
              </form>
            ) : (
              <button type="button" className="community-icon-btn" aria-label="Search topics" onClick={() => setSearchOpen(true)}>
                <Icon name="search" size={20} />
              </button>
            )}
            {onReports && (
              <button type="button" className="btn-outline community-reports" onClick={onReports}>
                Reports
              </button>
            )}
            <button type="button" className="btn-filled" onClick={onNew}>
              <Icon name="edit" size={16} />
              New topic
            </button>
          </div>
        </div>
      </div>

      {failed && (
        <p className="error" role="alert">
          {failed}
        </p>
      )}
      {!current && !failed && <p className="empty">Loading topics…</p>}
      {current && current.items.length === 0 && (
        <p className="empty">
          {tab === 'unread'
            ? 'No unread replies. Replies to topics you wrote or replied to show up here.'
            : tab === 'mine'
              ? "You haven't posted or replied yet."
              : tab === 'hot'
                ? 'Nothing hot in the last two weeks.'
                : tab === 'featured'
                  ? 'No featured topics yet. Moderators feature the most helpful ones.'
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
                      {p.pinned && (
                        <span className="community-pin" aria-label="Pinned">
                          <Icon name="pin" size={15} />
                        </span>
                      )}
                      {p.title}
                    </button>
                    {p.featured && (
                      <span className="community-featured" title="Featured by the moderators">
                        ★ Featured
                      </span>
                    )}
                    {p.hot && (
                      <span className="community-hot" role="img" aria-label="Hot topic" title="One of the hottest topics right now">
                        🔥
                      </span>
                    )}
                    {p.new && <span className="community-new-dot" aria-label="New" title="New: you haven't opened it" />}
                    {!!p.unread && (
                      <span className="community-count" title={`${p.unread} new ${p.unread === 1 ? 'reply' : 'replies'}`}>
                        {p.unread}
                        <span className="visually-hidden"> new {p.unread === 1 ? 'reply' : 'replies'}</span>
                      </span>
                    )}
                    <span className="community-topic-meta">
                      <button
                        type="button"
                        className="community-category-link"
                        aria-label={`Show only ${sectionName(p.section)}`}
                        title={`Show only ${sectionName(p.section)}`}
                        onClick={() => onFilters({ ...filters, section: p.section })}
                      >
                        <Category section={p.section} label={sectionName(p.section)} />
                      </button>
                      <span className="visually-hidden">Started by {p.author}</span>
                    </span>
                    {p.pinned && p.excerpt && <span className="community-excerpt">{p.excerpt}</span>}
                  </td>
                  <td className="col-users">
                    <span className="community-avatars">
                      {p.participants.map((name, i) => (
                        <Avatar key={`${name}-${i}`} name={name} />
                      ))}
                    </span>
                  </td>
                  <td className={`col-num${heat(p.comments, REPLY_HEAT)}`}>{compact(p.comments)}</td>
                  <td className={`col-num col-views${heat(p.views, VIEW_HEAT)}`}>{compact(p.views)}</td>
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
