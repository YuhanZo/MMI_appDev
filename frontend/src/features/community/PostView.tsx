import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { Comment, Post } from '../../types'
import { useAuth } from '../auth/authContext'
import Avatar from './Avatar'
import { ago, compact, sectionName } from './labels'
import { Category } from './PostList'

/** One entry in the topic: the avatar beside the author, when, and what they wrote. */
function Entry({ author, at, label, children }: { author: string; at: string; label: string; children: ReactNode }) {
  return (
    <article className="community-entry" aria-label={label}>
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
  onBack,
  onEdit,
  onDeleted,
}: {
  postId: number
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
  const [sending, setSending] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  // Loaded again after signing in or out, so "voted" and "mine" are the account's.
  const userId = user?.id ?? null
  useEffect(() => {
    let live = true
    Promise.all([api.getPost(postId), api.listComments(postId)])
      .then(([p, c]) => {
        if (!live) return
        setPost(p)
        setComments(c)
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
      const added = await api.addComment(post.id, reply.trim())
      setComments((c) => [...c, added])
      setPost((p) => (p ? { ...p, comments: p.comments + 1, participants: p.participants.includes(added.author) ? p.participants : [...p.participants, added.author].slice(0, 5) } : p))
      setReply('')
    } catch (err) {
      setActionError(`Couldn't post the reply: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setSending(false)
    }
  }

  async function removeReply(id: number) {
    try {
      await api.deleteComment(id)
      setComments((c) => c.filter((x) => x.id !== id))
      setPost((p) => (p ? { ...p, comments: p.comments - 1 } : p))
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
          {post.participants.map((name) => (
            <Avatar key={name} name={name} />
          ))}
        </span>
      </div>

      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}

      <section aria-label="Replies">
        {comments.map((c, i) => (
          <Entry key={c.id} author={c.author} at={c.created_at} label={`Reply ${i + 1} by ${c.author}`}>
            <p className="community-body">{c.body}</p>
            {c.mine && (
              <div className="community-entry-actions">
                <button type="button" className="community-text-btn" onClick={() => void removeReply(c.id)}>
                  Delete reply
                </button>
              </div>
            )}
          </Entry>
        ))}
      </section>

      {user ? (
        <form className="community-reply" onSubmit={(e) => void sendReply(e)}>
          <label className="post-field">
            Reply
            <textarea rows={4} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} />
          </label>
          <button type="submit" className="btn-filled" disabled={sending || !reply.trim()}>
            {sending ? 'Posting…' : 'Reply'}
          </button>
        </form>
      ) : (
        <button type="button" className="btn-outline community-reply-signin" onClick={() => void requireSignIn()}>
          Sign in to reply
        </button>
      )}
    </div>
  )
}
