import { useState } from 'react'
import AlbumPage from './AlbumPage'
import ProfileOverview from './ProfileOverview'
import ProfileView from './ProfileView'

/**
 * "My Profile": the overview first; Edit Profile opens the full profile and Open album
 * the interview album, each linking back. Each page loads fresh when shown, so the
 * overview reflects what was just edited.
 */
export default function ProfilePage() {
  const [page, setPage] = useState<'overview' | 'edit' | 'album'>('overview')
  const back = () => setPage('overview')
  if (page === 'edit') return <ProfileView onBack={back} />
  if (page === 'album') return <AlbumPage onBack={back} />
  return <ProfileOverview onEdit={() => setPage('edit')} onOpenAlbum={() => setPage('album')} />
}
