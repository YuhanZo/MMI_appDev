import { useState, type ReactNode } from 'react'
import type { AuthUser } from '../../types'

/** The account's photo in a round `.avatar`, or `fallback` (its initials) without one or
 * if the photo fails to load. */
export default function UserAvatar({
  user,
  fallback,
  className = 'avatar',
}: {
  user: AuthUser | null
  fallback: ReactNode
  className?: string
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const url = user?.avatar_url
  return (
    <span className={className} aria-hidden="true">
      {url && failed !== url ? <img className="avatar-photo" src={url} alt="" onError={() => setFailed(url)} /> : fallback}
    </span>
  )
}
