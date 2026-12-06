import { useState } from 'react'
import type { PostFilters } from '../../api'
import type { Post } from '../../types'
import { useAuth } from '../auth/authContext'
import './community.css'
import PostEditor from './PostEditor'
import PostList from './PostList'
import PostView from './PostView'

type Screen = { kind: 'list' } | { kind: 'post'; id: number } | { kind: 'write'; editing: Post | null }

const START: PostFilters = { section: 'interview', q: '', sort: 'latest' }

/** The Community page: a section's topics, one topic, or the editor. The list's filters
 * (including the open section, where New topic posts) are kept here, so going back from
 * a topic shows the same list. */
export default function CommunityView() {
  const { requireSignIn } = useAuth()
  const [screen, setScreen] = useState<Screen>({ kind: 'list' })
  const [filters, setFilters] = useState<PostFilters>(START)
  const [version, setVersion] = useState(0) // bumped after a change, so the list loads again

  function changed() {
    setVersion((v) => v + 1)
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
  if (screen.kind === 'post') {
    return (
      <PostView
        key={screen.id}
        postId={screen.id}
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
    />
  )
}
