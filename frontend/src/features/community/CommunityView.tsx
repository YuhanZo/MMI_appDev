import { useEffect, useState } from 'react'
import * as api from '../../api'
import type { PostFilters } from '../../api'
import type { Post } from '../../types'
import { useAuth } from '../auth/authContext'
import './community.css'
import PostEditor from './PostEditor'
import PostList from './PostList'
import PostView from './PostView'
import ReportsView from './ReportsView'

type Screen =
  | { kind: 'list' }
  | { kind: 'post'; id: number; comment?: number | null } // comment: a reply to go to
  | { kind: 'write'; editing: Post | null }
  | { kind: 'reports' }

const START: PostFilters = { section: null, q: '', sort: 'latest' }

/** The Community page: the topics (every section together, or one), one topic, or the
 * editor. The list's filters (including the chosen section, where New topic posts) are
 * kept here, so going back from a topic shows the same list. */
/** Opens a topic from elsewhere (a notification), once per nonce, at a reply if given. */
export interface OpenTopicRequest {
  nonce: number
  postId: number
  commentId: number | null
}

export default function CommunityView({
  unread = 0,
  onActivity,
  openRequest = null,
}: {
  unread?: number // your topics with unread replies (counted by the app, for the sidebar too)
  onActivity?: () => void // a topic was opened, written or changed: the unread count may differ
  openRequest?: OpenTopicRequest | null
} = {}) {
  const { user, requireSignIn } = useAuth()
  const [screen, setScreen] = useState<Screen>({ kind: 'list' })
  // Each open request is acted on once, when it arrives (set while rendering, so no frame
  // of the previous screen shows). One from before this page was mounted (it was remounted
  // for another account) was meant for the previous one, so it counts as seen.
  const [seenOpen, setSeenOpen] = useState<number | null>(openRequest?.nonce ?? null)
  if (openRequest && openRequest.nonce !== seenOpen) {
    setSeenOpen(openRequest.nonce)
    setScreen({ kind: 'post', id: openRequest.postId, comment: openRequest.commentId })
  }
  // Whether the signed-in account moderates (COMMUNITY_MODERATORS): then Reports, Hide and Pin show.
  const userId = user?.id ?? null
  const [moderates, setModerates] = useState<{ userId: number; yes: boolean } | null>(null)
  const moderator = moderates !== null && moderates.userId === userId && moderates.yes
  useEffect(() => {
    if (userId === null) return
    let live = true
    api
      .myCommunityIdentity()
      .then((me) => live && setModerates({ userId, yes: me.moderator }))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [userId])
  const [filters, setFilters] = useState<PostFilters>(START)
  const [version, setVersion] = useState(0) // bumped after a change, so the list loads again

  function changed() {
    setVersion((v) => v + 1)
    onActivity?.()
  }

  // Unread and My topics are your own topics, so they need an account.
  async function showView(view: api.PostFilters['view']) {
    if (!(await requireSignIn())) return
    setFilters((f) => ({ ...f, view }))
  }

  async function write() {
    if (await requireSignIn()) setScreen({ kind: 'write', editing: null })
  }

  if (screen.kind === 'write') {
    return (
      <PostEditor
        section={filters.section}
        editing={screen.editing}
        onSaved={(post) => {
          changed()
          setScreen({ kind: 'post', id: post.id })
        }}
        onCancel={() => setScreen(screen.editing ? { kind: 'post', id: screen.editing.id } : { kind: 'list' })}
      />
    )
  }
  if (screen.kind === 'reports' && moderator) {
    return (
      <ReportsView
        onBack={() => {
          changed()
          setScreen({ kind: 'list' })
        }}
        onOpen={(id) => setScreen({ kind: 'post', id })}
      />
    )
  }
  if (screen.kind === 'post') {
    return (
      <PostView
        key={`${screen.id}-${seenOpen ?? 0}`}
        postId={screen.id}
        focusComment={screen.comment ?? null}
        onLoaded={onActivity}
        moderator={moderator}
        onBack={() => {
          changed() // votes and comments may have changed
          setScreen({ kind: 'list' })
        }}
        onEdit={(post) => setScreen({ kind: 'write', editing: post })}
        onDeleted={() => {
          changed()
          setScreen({ kind: 'list' })
        }}
      />
    )
  }
  return (
    <PostList
      filters={filters}
      onFilters={setFilters}
      version={version}
      onOpen={(id) => setScreen({ kind: 'post', id })}
      onNew={() => void write()}
      onReports={moderator ? () => setScreen({ kind: 'reports' }) : undefined}
      onView={(view) => void showView(view)}
      unread={user ? unread : 0}
    />
  )
}
