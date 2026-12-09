import type { ApplicationStatus } from '../../types'

/** In the order an application moves through them. */
export const STATUSES: ApplicationStatus[] = ['wishlist', 'applied', 'oa', 'interview', 'offer', 'rejected']

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  wishlist: 'Wishlist',
  applied: 'Applied',
  oa: 'OA',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
}
