import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { Comment, Post, ReportResult } from '../../types'
import { useAuth } from '../auth/authContext'
import Avatar from './Avatar'
import { ago, compact, sectionName } from './labels'
import { Category } from './PostList'
import ReportDialog from './ReportDialog'

/** One entry in the topic: the avatar beside the author, when, and what they wrote. */
function Entry({
  author,
  at,
  label,
  id,
  highlighted = false,
  children,
}: {
  author: string
  at: string
  label: string
  id?: string
  highlighted?: boolean // just jumped to from a reply quoting it
  children: ReactNode
}) {
  return (
    <article id={id} className={`community-entry${highlighted ? ' highlighted' : ''}`} aria-label={label}>
      <Avatar name={author} size={44} />
      <div className="community-entry-main">
        <header className="community-entry-head">
          <strong>{author}</strong>
          <time dateTime={at} title={new Date(at).toLocaleString()}>
            {ago(at)}
          </time>
        </header>
        {children}
      </div>
    </article>
  )
}

/** A topic, forum style: the post, a summary bar, then the replies and a reply box. */
export default function PostView({
  postId,
  focusComment = null,
  onLoaded,
  moderator = false,
  onBack,
  onEdit,
  onDeleted,
}: {
  postId: number
  focusComment?: number | null // a reply to go to once loaded (from a notification)
  onLoaded?: () => void // opened: its notifications and unread replies are read now
  moderator?: boolean // can hide and pin
  onBack: () => void
  onEdit: (post: Post) => void
  onDeleted: () => void
}) {
  const { user, requireSignIn } = useAuth()
  const [post, setPost] = useState<Post | null>(null)
  const [comments, setComments] = useState<Comment[]>([])
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [reply, setReply] = useState('')
  const [replyingTo, setReplyingTo] = useState<Comment | null>(null) // the reply being answered, if any
  const [replyAnonymously, setReplyAnonymously] = useState(false)
  const [highlighted, setHighlighted] = useState<number | null>(null)
  const replyBox = useRef<HTMLTextAreaElement>(null)
  const loaded = useRef(onLoaded)
  useEffect(() => {
    loaded.current = onLoaded
  }, [onLoaded])
  const [sending, setSending] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [reporting, setReporting] = useState<{ post_id: number } | { comment_id: number } | null>(null)
  const [notice, setNotice] = useState('')

  // Loaded again after signing in or out, so "voted" and "mine" are the account's.
  const userId = user?.id ?? null
  useEffect(() => {
    let live = true
    Promise.all([api.getPost(postId), api.listComments(postId)])
      .then(([p, c]) => {
        if (!live) return
        setPost(p)
        setComments(c)
        loaded.current?.()
      })
      .catch((e) => live && setLoadError(`Couldn't load this topic: ${String(e)}`))
    return () => {
      live = false
    }
  }, [postId, userId])

  async function toggleVote() {
    if (!post || !(await requireSignIn())) return
    setActionError('')
    try {
      const result = await (post.voted ? api.unvotePost(post.id) : api.votePost(post.id))
      setPost((p) => (p ? { ...p, votes: result.votes, voted: result.voted } : p))
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e))
    }
  }

  async function sendReply(e: FormEvent) {
    e.preventDefault()
    if (!post || !reply.trim()) return
    setSending(true)
    setActionError('')
    try {
      const added = await api.addComment(post.id, reply.trim(), replyingTo?.id ?? null, replyAnonymously)
      setComments((c) => [...c, added])
      setReplyingTo(null)
      setPost((p) => (p ? { ...p, comments: p.comments + 1, participants: p.participants.includes(added.author) ? p.participants : [...p.participants, added.author].slice(0, 5) } : p))
      setReply('')
    } catch (err) {
      setActionError(`Couldn't post the reply: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setSending(false)
    }
  }

  // Reply to one reply: the box says whom it answers, and the reply will quote it.
  async function answer(c: Comment) {
    if (!(await requireSignIn())) return
    setReplyingTo(c)
    replyBox.current?.focus()
  }

  // From a quote, go to the reply it quotes and light it up briefly.
  function showReply(id: number) {
    document.getElementById(`reply-${id}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    setHighlighted(id)
    window.setTimeout(() => setHighlighted((h) => (h === id ? null : h)), 2000)
  }

  // Opened from a notification about a reply: go to it once the replies are shown.
  const focused = useRef(false)
  useEffect(() => {
    if (focusComment === null || focused.current || !comments.some((c) => c.id === focusComment)) return
    focused.current = true
    showReply(focusComment)
  })

  async function removeReply(id: number) {
    try {
      await api.deleteComment(id)
      setComments((c) => c.filter((x) => x.id !== id))
      setPost((p) => (p ? { ...p, comments: p.comments - 1 } : p))
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e))
    }
  }

  async function startReport(target: { post_id: number } | { comment_id: number }) {
    if (await requireSignIn()) setReporting(target)
  }

  function reported(result: ReportResult) {
    const target = reporting
    setReporting(null)
    if (target && 'post_id' in target && result.hidden) {
      onDeleted() // hidden for everyone now: back to the list
      return
    }
    if (target && 'comment_id' in target && result.hidden) {
      setComments((c) => c.filter((x) => x.id !== target.comment_id))
      setPost((p) => (p ? { ...p, comments: p.comments - 1 } : p))
    }
    setNotice('Thanks for reporting it. A moderator will take a look.')
  }

  async function moderateIt(kind: 'post' | 'reply', id: number, action: 'hide' | 'pin' | 'unpin' | 'feature' | 'unfeature') {
    setActionError('')
    try {
      await api.moderate({ kind, id, action })
      if (kind === 'post' && action === 'hide') return onDeleted()
      if (kind === 'reply') {
        setComments((c) => c.filter((x) => x.id !== id))
        setPost((p) => (p ? { ...p, comments: p.comments - 1 } : p))
      } else if (action === 'pin' || action === 'unpin') {
        setPost((p) => (p ? { ...p, pinned: action === 'pin' } : p))
      } else {
        setPost((p) => (p ? { ...p, featured: action === 'feature' } : p))
      }
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e))
    }
  }

  async function removePost() {
    if (!post) return
    try {
      await api.deletePost(post.id)
      onDeleted()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e))
      setConfirmingDelete(false)
    }
  }

  const back = (
    <button type="button" className="community-back" onClick={onBack}>
      <Icon name="back" size={18} />
      Back to topics
    </button>
  )
  if (loadError || !post) {
    return (
      <>
        {back}
        {loadError ? (
          <p className="error" role="alert">
            {loadError}
          </p>
        ) : (
          <p className="empty">Loading the topic…</p>
        )}
      </>
    )
  }

  return (
    <div className="community-topic-page">
      {back}
      <h1 id="community-topic-title">{post.title}</h1>
      <p className="community-topic-meta">
        <Category section={post.section} label={sectionName(post.section)} />
        {post.featured && <span className="community-featured">★ Featured</span>}
      </p>

      <Entry author={post.author} at={post.created_at} label={post.title}>
        <p className="community-body">{post.body}</p>
        {post.updated_at !== post.created_at && <p className="community-edited">Edited {ago(post.updated_at)} ago</p>}

        <div className="community-entry-actions">
          <button
            type="button"
            className={`community-like${post.voted ? ' on' : ''}`}
            aria-pressed={post.voted}
            aria-label={`Helpful, ${post.votes}`}
            disabled={post.mine}
            title={post.mine ? "You can't mark your own post helpful" : 'Mark as helpful'}
            onClick={() => void toggleVote()}
          >
            <Icon name="heart" size={18} />
            {post.votes}
          </button>
          {post.mine && !confirmingDelete && (
            <>
              <button type="button" className="community-text-btn" onClick={() => onEdit(post)}>
                Edit
              </button>
              <button type="button" className="community-text-btn" onClick={() => setConfirmingDelete(true)}>
                Delete
              </button>
            </>
          )}
          {!post.mine && (
            <button type="button" className="community-text-btn" onClick={() => void startReport({ post_id: post.id })}>
              Report
            </button>
          )}
          {moderator && (
            <>
              <button type="button" className="community-text-btn" onClick={() => void moderateIt('post', post.id, post.pinned ? 'unpin' : 'pin')}>
                {post.pinned ? 'Unpin' : 'Pin'}
              </button>
              <button
                type="button"
                className="community-text-btn"
                onClick={() => void moderateIt('post', post.id, post.featured ? 'unfeature' : 'feature')}
              >
                {post.featured ? 'Unfeature' : 'Feature'}
              </button>
              <button type="button" className="community-text-btn" onClick={() => void moderateIt('post', post.id, 'hide')}>
                Hide
              </button>
            </>
          )}
          {confirmingDelete && (
            <span className="community-confirm" role="group" aria-label="Delete this topic?">
              Delete this topic and its replies?
              <button type="button" className="btn-filled" onClick={() => void removePost()}>
                Delete
              </button>
              <button type="button" className="btn-outline" onClick={() => setConfirmingDelete(false)}>
                Keep it
              </button>
            </span>
          )}
        </div>
      </Entry>

      <div className="community-summary" aria-label="Topic summary">
        <span>
          <strong>{compact(post.comments)}</strong> replies
        </span>
        <span>
          <strong>{compact(post.views)}</strong> views
        </span>
        <span>
          <strong>{compact(post.votes)}</strong> helpful
        </span>
        <span className="community-avatars" aria-label="Participants">
          {post.participants.map((name, i) => (
            <Avatar key={`${name}-${i}`} name={name} />
          ))}
        </span>
      </div>

      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}
      {notice && (
        <p className="community-notice" role="status">
          {notice}
        </p>
      )}

      <section aria-label="Replies">
        {comments.map((c, i) => (
          <Entry
            key={c.id}
            id={`reply-${c.id}`}
            highlighted={highlighted === c.id}
            author={c.author}
            at={c.created_at}
            label={`Reply ${i + 1} by ${c.author}`}
          >
            {c.reply_to &&
              (c.reply_to.removed ? (
                <p className="community-quote removed">↪ In reply to a reply that was removed</p>
              ) : (
                <button type="button" className="community-quote" onClick={() => showReply(c.reply_to!.id)}>
                  ↪ <strong>{c.reply_to.author}</strong>: “{c.reply_to.excerpt}”
                </button>
              ))}
            <p className="community-body">{c.body}</p>
            <div className="community-entry-actions">
              <button type="button" className="community-text-btn" aria-label={`Reply to ${c.author}`} onClick={() => void answer(c)}>
                Reply
              </button>
              {c.mine ? (
                <button type="button" className="community-text-btn" onClick={() => void removeReply(c.id)}>
                  Delete reply
                </button>
              ) : (
                <button type="button" className="community-text-btn" onClick={() => void startReport({ comment_id: c.id })}>
                  Report
                </button>
              )}
              {moderator && (
                <button type="button" className="community-text-btn" onClick={() => void moderateIt('reply', c.id, 'hide')}>
                  Hide reply
                </button>
              )}
            </div>
          </Entry>
        ))}
      </section>

      {user ? (
        <form className="community-reply" onSubmit={(e) => void sendReply(e)}>
          {replyingTo && (
            <p className="community-replying">
              Replying to <strong>{replyingTo.author}</strong>
              <button
                type="button"
                className="community-text-btn"
                aria-label="Don't reply to them"
                onClick={() => setReplyingTo(null)}
              >
                ×
              </button>
            </p>
          )}
          <label className="post-field">
            Reply
            <textarea ref={replyBox} rows={4} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} />
          </label>
          <div className="community-reply-actions">
            <label className="post-anonymous">
              <input type="checkbox" checked={replyAnonymously} onChange={(e) => setReplyAnonymously(e.target.checked)} />
              Reply anonymously
            </label>
            <button type="submit" className="btn-filled" disabled={sending || !reply.trim()}>
              {sending ? 'Posting…' : 'Reply'}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn-outline community-reply-signin" onClick={() => void requireSignIn()}>
          Sign in to reply
        </button>
      )}
      {reporting && <ReportDialog target={reporting} onDone={reported} onClose={() => setReporting(null)} />}
    </div>
  )
}
