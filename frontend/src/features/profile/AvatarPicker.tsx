import { useRef, useState } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import { useAuth } from '../auth/authContext'
import UserAvatar from '../auth/UserAvatar'
import AvatarEditor from './AvatarEditor'

const TYPES = ['image/png', 'image/jpeg', 'image/webp']
const MAX_PICK_BYTES = 20 * 1024 * 1024 // the original; what's uploaded is a small crop

/**
 * The Profile's photo: click it to choose a picture, frame it, and save. `withActions` adds
 * "Change photo" and "Remove" buttons beside it (the Edit Profile card; the overview has no
 * room for them, and its photo alone opens the picker).
 */
export default function AvatarPicker({
  initials,
  avatarClassName = 'career-profile-avatar',
  withActions = true,
}: {
  initials: string
  avatarClassName?: string
  withActions?: boolean
}) {
  const { user, updateAccount } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const hasPhoto = Boolean(user?.avatar_url)

  function pick(chosen: File | undefined) {
    if (input.current) input.current.value = '' // choosing the same file again still fires
    if (!chosen) return
    if (!TYPES.includes(chosen.type)) {
      setError('Use a PNG, JPEG or WebP image.')
    } else if (chosen.size > MAX_PICK_BYTES) {
      setError('That picture is over 20 MB. Try a smaller one.')
    } else {
      setError('')
      setFile(chosen)
    }
  }

  async function save(photo: Blob) {
    updateAccount(await api.uploadAvatar(photo))
    setFile(null)
  }

  async function remove() {
    setRemoving(true)
    setError('')
    try {
      updateAccount(await api.removeAvatar())
    } catch (err) {
      setError(`Couldn't remove the photo: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setRemoving(false)
    }
  }

  return (
    <div className="avatar-picker">
      <button
        type="button"
        className="avatar-picker-button"
        aria-label={hasPhoto ? 'Change profile photo' : 'Add a profile photo'}
        onClick={() => input.current?.click()}
      >
        <UserAvatar user={user} fallback={initials} className={`avatar ${avatarClassName}`} />
        <span className="avatar-picker-badge" aria-hidden="true">
          <Icon name="edit" size={14} />
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept={TYPES.join(',')}
        hidden
        aria-label="Profile photo file"
        onChange={(e) => pick(e.target.files?.[0])}
      />
      {withActions && (
        <div className="avatar-picker-actions">
          <button type="button" className="avatar-picker-action" onClick={() => input.current?.click()}>
            <Icon name="upload" size={16} />
            {hasPhoto ? 'Change photo' : 'Upload photo'}
          </button>
          {hasPhoto && (
            <button
              type="button"
              className="avatar-picker-action avatar-picker-action-remove"
              disabled={removing}
              onClick={() => void remove()}
            >
              <Icon name="trash" size={16} />
              {removing ? 'Removing…' : 'Remove'}
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {file && <AvatarEditor file={file} onSave={save} onClose={() => setFile(null)} />}
    </div>
  )
}
