import { useEffect, useState, type FormEvent } from 'react'
import * as api from '../../api'
import type { Post, PostSection } from '../../types'
import { SECTIONS, sectionName } from './labels'

/** Writes a topic in `section` (the section the writer was in), or edits one. Opened from
 * every section together (`section` null), the writer picks one first. Just one text box:
 * the first line becomes the title. The author is shown by their username (or as
 * Anonymous, if ticked), so there's nothing else to fill in. */
export default function PostEditor({
  section,
  editing = null,
  onSaved,
  onCancel,
}: {
  section: PostSection | null
  editing?: Post | null
  onSaved: (post: Post) => void
  onCancel: () => void
}) {
  const [body, setBody] = useState(editing?.body ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [postingAs, setPostingAs] = useState<string | null>(editing?.author ?? null)
  const [anonymous, setAnonymous] = useState(false)
  const [picked, setPicked] = useState<PostSection | null>(null) // when opened from all sections
  const where = editing?.section ?? section ?? picked

  useEffect(() => {
    if (editing) return // an edit keeps how the post was signed
    let live = true
    api
      .myCommunityIdentity()
      .then((me) => live && setPostingAs(me.label))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [editing])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const text = body.trim()
    if (!where) {
      setError('Pick a category first.')
      return
    }
    if (text.length < 3) {
      setError('Write something first.')
      return
    }
    setSaving(true)
    setError('')
    try {
      onSaved(editing ? await api.updatePost(editing.id, text) : await api.createPost({ section: where, body: text, anonymous }))
    } catch (err) {
      setError(`Couldn't post it: ${err instanceof Error ? err.message : String(err)}`)
      setSaving(false)
    }
  }

  return (
    <form className="post-editor" onSubmit={submit} noValidate aria-label={editing ? 'Edit topic' : 'New topic'}>
      <h1>{editing ? 'Edit topic' : 'New topic'}</h1>
      {!editing && section === null && (
        <div className="post-pick" role="radiogroup" aria-label="Category">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={picked === s.id}
              className="community-chip"
              onClick={() => {
                setPicked(s.id)
                setError('')
              }}
            >
              <span className={`community-swatch cat-${s.id}`} aria-hidden="true" />
              {s.label}
            </button>
          ))}
        </div>
      )}
      <p className="post-where">
        {where ? (
          <>
            Posting in{' '}
            <span className="community-category">
              <span className={`community-swatch cat-${where}`} aria-hidden="true" />
              {sectionName(where)}
            </span>
          </>
        ) : (
          'Pick a category to post in'
        )}
        {(postingAs || anonymous) && (
          <>
            {' '}as <strong>{anonymous ? 'Anonymous' : postingAs}</strong>
          </>
        )}
      </p>
      <label className="visually-hidden" htmlFor="post-body">
        Your post
      </label>
      <textarea
        id="post-body"
        className="post-body"
        rows={10}
        maxLength={10_000}
        autoFocus
        value={body}
        placeholder={SECTIONS.find((s) => s.id === where)?.prompt ?? 'The first line is the title, then the details.'}
        onChange={(e) => setBody(e.target.value)}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions post-actions">
        {!editing && (
          <label className="post-anonymous">
            <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
            Post anonymously
          </label>
        )}
        <button type="button" className="btn-outline" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn-filled" disabled={saving || !body.trim()}>
          {saving ? 'Posting…' : editing ? 'Save changes' : 'Post'}
        </button>
      </div>
    </form>
  )
}
