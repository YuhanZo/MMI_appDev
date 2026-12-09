import { useState } from 'react'
import BadgesPage from '../journey/BadgesPage'
import AlbumPage from './AlbumPage'
import ProfileOverview from './ProfileOverview'
import ProfileView from './ProfileView'

/**
 * "My Profile": the overview first; Edit Profile opens the full profile, Open album the
 * interview album and Badges the badges with this week's recap, each linking back. Each
 * page loads fresh when shown, so the overview reflects what was just edited.
 */
export default function ProfilePage({ onOpenResumeStudio }: { onOpenResumeStudio?: () => void } = {}) {
  const [page, setPage] = useState<'overview' | 'edit' | 'album' | 'badges'>('overview')
  const back = () => setPage('overview')
  if (page === 'edit') return <ProfileView onBack={back} onOpenResumeStudio={onOpenResumeStudio} />
  if (page === 'album') return <AlbumPage onBack={back} />
  if (page === 'badges') return <BadgesPage onBack={back} />
  return (
    <ProfileOverview onEdit={() => setPage('edit')} onOpenAlbum={() => setPage('album')} onOpenBadges={() => setPage('badges')} />
  )
}
