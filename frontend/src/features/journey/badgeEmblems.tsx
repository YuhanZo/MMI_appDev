// Badge emblems: 32x32 line art in an engraved style, drawn with currentColor strokes.
// `classic` (a star in a laurel wreath) stands for the badges as a whole, e.g. on the profile's entry.
import type { ReactNode } from 'react'
import type { BadgeId } from '../../types'

export const EMBLEMS: Record<BadgeId | 'classic', ReactNode> = {
  first_steps: (
    <>
      <path d="M10.2 23.6c-2.4.1-3.7-2-3.5-4.8.2-3 1.7-5.3 3.6-5.3 1.9 0 2.8 2.5 2.5 5.3-.3 2.9-.9 4.7-2.6 4.8z"/><path d="M8.2 26.2c.4 1.1 1.4 1.6 2.4 1.4 1-.2 1.5-1 1.4-2"/><circle cx="7.6" cy="11.2" r=".9"/><circle cx="9.6" cy="10.1" r="1"/><circle cx="11.9" cy="10.4" r=".9"/><path d="M21.8 17.6c-2.4.1-3.7-2-3.5-4.8.2-3 1.7-5.3 3.6-5.3 1.9 0 2.8 2.5 2.5 5.3-.3 2.9-.9 4.7-2.6 4.8z"/><path d="M19.8 20.2c.4 1.1 1.4 1.6 2.4 1.4 1-.2 1.5-1 1.4-2"/><circle cx="19.2" cy="5.2" r=".9"/><circle cx="21.2" cy="4.1" r="1"/><circle cx="23.5" cy="4.4" r=".9"/>
    </>
  ),
  ten_down: (
    <>
      <path d="M9.5 26C5.6 23.6 4 19.6 4.6 15.2M22.5 26c3.9-2.4 5.5-6.4 4.9-10.8"/><path d="M5.2 21.6c-1.7-.2-2.8-1.3-3-2.8 1.6-.2 2.8.7 3 2.8zM4.6 17.4c-1.6-.6-2.4-1.9-2.3-3.4 1.6.2 2.5 1.4 2.3 3.4zM5.1 13.3c-1.4-.9-1.9-2.4-1.5-3.8 1.4.5 2 1.9 1.5 3.8zM7.8 24.6c-1.6.4-3-.2-3.7-1.6 1.5-.5 2.9.1 3.7 1.6z"/><path d="M26.8 21.6c1.7-.2 2.8-1.3 3-2.8-1.6-.2-2.8.7-3 2.8zM27.4 17.4c1.6-.6 2.4-1.9 2.3-3.4-1.6.2-2.5 1.4-2.3 3.4zM26.9 13.3c1.4-.9 1.9-2.4 1.5-3.8-1.4.5-2 1.9-1.5 3.8zM24.2 24.6c1.6.4 3-.2 3.7-1.6-1.5-.5-2.9.1-3.7 1.6z"/><path d="M13 27.4l3-1.6 3 1.6"/><text x="16" y="20.2" textAnchor="middle" fontFamily="Georgia,serif" fontSize="10" fontWeight="700" fill="currentColor" stroke="none">10</text>
    </>
  ),
  gold_standard: (
    <>
      <path d="M9.4 7h13.2l5 6.6L16 27 4.4 13.6z"/><path d="M4.4 13.6h23.2M12.6 7l-2.4 6.6L16 27l5.8-13.4L19.4 7M10.2 13.6 16 7l5.8 6.6"/><path d="M25.6 3.4v3M24.1 4.9h3" strokeWidth="1"/><path d="M5.2 22.2v2.4M4 23.4h2.4" strokeWidth="1"/>
    </>
  ),
  all_rounder: (
    <>
      <circle cx="11.6" cy="12.4" r="6.4"/><circle cx="20.4" cy="12.4" r="6.4"/><circle cx="16" cy="20" r="6.4"/><circle cx="16" cy="15" r="1.1" fill="currentColor" stroke="none"/>
    </>
  ),
  perfect_answer: (
    <>
      <circle cx="14" cy="18" r="10"/><circle cx="14" cy="18" r="6.4"/><circle cx="14" cy="18" r="2.6"/><path d="M14 18 26.6 5.4"/><path d="M23.6 4.6l3 .8.8 3M26.2 2.6l1 3.4 3.4 1" /><path d="M14 18l-.2-.2" strokeWidth="2.4"/>
    </>
  ),
  week_of_habit: (
    <>
      <rect x="4.5" y="7" width="23" height="20" rx="2.5"/><path d="M4.5 12.5h23M10 4.5V9M22 4.5V9"/><path d="M8.2 16.6l1 1 1.8-2M13.2 16.6l1 1 1.8-2M18.2 16.6l1 1 1.8-2M23.2 16.6l1 1 1.8-2M8.2 21.6l1 1 1.8-2M13.2 21.6l1 1 1.8-2M18.2 21.6l1 1 1.8-2" strokeWidth="1.1"/><circle cx="24.6" cy="21.6" r="1.3" strokeWidth="1"/>
    </>
  ),
  thirty_days: (
    <>
      <path d="M19.6 4.6A11.6 11.6 0 1 0 27.4 22 9.4 9.4 0 0 1 19.6 4.6z"/><path d="M24.2 6.2l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7zM27.6 12.8l.4.9.9.4-.9.4-.4.9-.4-.9-.9-.4.9-.4z" strokeWidth="1"/><text x="21.4" y="22.8" textAnchor="middle" fontFamily="Georgia,serif" fontSize="7.4" fontWeight="700" fill="currentColor" stroke="none">30</text>
    </>
  ),
  first_application: (
    <>
      <rect x="3.6" y="8" width="24.8" height="17" rx="2"/><path d="M3.8 8.6 16 18l12.2-9.4"/><path d="M3.8 24.4l8.6-8M28.2 24.4l-8.6-8" strokeWidth="1"/><circle cx="16" cy="19.4" r="3.4" fill="currentColor" fillOpacity=".18"/><path d="M14.8 19.4h2.4M16 18.2v2.4" strokeWidth="1"/>
    </>
  ),
  ten_applications: (
    <>
      <path d="M8.4 6.4h13.2l4 4v14.4"/><path d="M6.4 8.6h13.2l4 4v15H6.4z"/><path d="M19.6 8.6v4h4"/><path d="M9.6 16.4h10.6M9.6 19.6h10.6M9.6 22.8h6.4" strokeWidth="1.1"/><path d="M10.4 4.2h13.2l4 4v14.4" strokeOpacity=".55"/>
    </>
  ),
  got_the_call: (
    <>
      <path d="M9.4 4.8l3.2 4.4c.5.7.4 1.6-.2 2.2l-1.8 1.8c1.4 2.9 3.8 5.4 6.8 6.8l1.8-1.8c.6-.6 1.5-.7 2.2-.2l4.4 3.2c.8.6.9 1.7.3 2.4l-2 2.4c-.8.9-2 1.3-3.2 1C13.4 25.4 6.6 18.6 5 11c-.3-1.2.1-2.4 1-3.2l2.4-2c.7-.6 1.8-.5 2.4.3z"/><path d="M18.6 8.4a6 6 0 0 1 5 5M19.6 4.2a10.2 10.2 0 0 1 8.2 8.2"/>
    </>
  ),
  offer: (
    <>
      <path d="M7 4.6h14.4l4 4V20"/><path d="M21.4 4.6v4h4"/><path d="M7 4.6v22.2h9"/><path d="M10.4 11h9.6M10.4 14.4h9.6M10.4 17.8h5.6" strokeWidth="1.1"/><circle cx="22.6" cy="23" r="4.4"/><circle cx="22.6" cy="23" r="2" fill="currentColor" fillOpacity=".25" strokeWidth="1"/><path d="M19.8 26.4l-1.6 4 2.4-.8 1.2 2 .8-3.6M25.4 26.4l1.6 4-2.4-.8-1.2 2-.8-3.6" strokeWidth="1"/>
    </>
  ),
  first_post: (
    <>
      <path d="M26.8 3.6C17.4 4.8 10.6 12.4 8.4 22.8l1.6.6C12.2 13.6 18.6 7 26.8 3.6z"/><path d="M26.8 3.6c-1.2 6-4.4 10.6-9.6 13.2l-2.8.6M22.6 6.6c-2.6 3.2-5 6.4-7 9.8M19.6 9.4l1.4 2.8M16.8 12.6l1.6 2.4" strokeWidth="1"/><path d="M8.4 22.8l-1.6 4.4M4.6 28.4c3.6-.8 7.4-.6 11 .4" strokeWidth="1.1"/>
    </>
  ),
  classic: (
    <>
      <path d="M9.5 26C5.6 23.6 4 19.6 4.6 15.2M22.5 26c3.9-2.4 5.5-6.4 4.9-10.8"/><path d="M5.2 21.6c-1.7-.2-2.8-1.3-3-2.8 1.6-.2 2.8.7 3 2.8zM4.6 17.4c-1.6-.6-2.4-1.9-2.3-3.4 1.6.2 2.5 1.4 2.3 3.4zM5.1 13.3c-1.4-.9-1.9-2.4-1.5-3.8 1.4.5 2 1.9 1.5 3.8zM7.8 24.6c-1.6.4-3-.2-3.7-1.6 1.5-.5 2.9.1 3.7 1.6z"/><path d="M26.8 21.6c1.7-.2 2.8-1.3 3-2.8-1.6-.2-2.8.7-3 2.8zM27.4 17.4c1.6-.6 2.4-1.9 2.3-3.4-1.6.2-2.5 1.4-2.3 3.4zM26.9 13.3c1.4-.9 1.9-2.4 1.5-3.8-1.4.5-2 1.9-1.5 3.8zM24.2 24.6c1.6.4 3-.2 3.7-1.6-1.5-.5-2.9.1-3.7 1.6z"/><path d="M16 8.6l2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7z"/><path d="M13 27.4l3-1.6 3 1.6"/>
    </>
  ),
}
