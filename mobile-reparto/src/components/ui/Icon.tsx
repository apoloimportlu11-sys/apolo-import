import type { ReactNode } from 'react'

export type IconName =
  | 'home'
  | 'users'
  | 'map'
  | 'clipboard'
  | 'bag'
  | 'user'
  | 'search'
  | 'chevronLeft'
  | 'chevronRight'
  | 'plus'
  | 'x'
  | 'clock'
  | 'phone'
  | 'navigation'
  | 'check'
  | 'logout'
  | 'wifi'
  | 'cloud'
  | 'trending'
  | 'more'
  | 'alert'
  | 'sync'
  | 'info'
  | 'camera'
  | 'truck'

const marks: Record<IconName, ReactNode> = {
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 20a5.5 5.5 0 0 1 11 0" />
      <path d="M16.2 5.4a3 3 0 0 1 0 5.2" />
      <path d="M17.6 14.5a5.5 5.5 0 0 1 2.9 5.5" />
    </>
  ),
  map: (
    <>
      <path d="M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.6" />
    </>
  ),
  clipboard: (
    <>
      <rect x="5" y="4.5" width="14" height="16.5" rx="2.4" />
      <path d="M9 4.5V3h6v1.5" />
      <path d="M9 10h6" />
      <path d="M9 14h4" />
    </>
  ),
  bag: (
    <>
      <path d="M5.2 8h13.6l-1 12.2H6.2L5.2 8Z" />
      <path d="M9 8a3 3 0 0 1 6 0" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  chevronLeft: <path d="m14 6-6 6 6 6" />,
  chevronRight: <path d="m10 6 6 6-6 6" />,
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  x: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  phone: (
    <path d="M7 3.8 9.5 8 7.6 9.9a14 14 0 0 0 6.5 6.5L16 14.5l4.2 2.4v3.2A1.6 1.6 0 0 1 18.6 21.7C10.5 21 3 13.5 2.3 5.4A1.6 1.6 0 0 1 3.9 3.8H7Z" />
  ),
  navigation: <path d="m12 3 7 18-7-4-7 4 7-18Z" />,
  check: <path d="m5 12 4.5 4.5L19 7" />,
  logout: (
    <>
      <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15" />
      <path d="m10 8-4 4 4 4" />
      <path d="M6 12h10" />
    </>
  ),
  wifi: (
    <>
      <path d="M3 9a14 14 0 0 1 18 0" />
      <path d="M6.5 12.6a9 9 0 0 1 11 0" />
      <path d="M10 16.1a4.2 4.2 0 0 1 4 0" />
      <circle cx="12" cy="19" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  cloud: (
    <>
      <path d="M7 18.5h10a4.2 4.2 0 0 0 .5-8.4A6 6 0 0 0 6.2 9.7 4.5 4.5 0 0 0 7 18.5Z" />
      <path d="m9.4 13.6 2 2 3.6-3.6" />
    </>
  ),
  trending: (
    <>
      <path d="m3 17 6-6 4 3 7-8" />
      <path d="M15 6h5v5" />
    </>
  ),
  more: (
    <>
      <circle cx="6" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.5 21 20H3L12 3.5Z" />
      <path d="M12 9v4.5" />
      <circle cx="12" cy="16.6" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  sync: (
    <>
      <path d="M4 12a8 8 0 0 1 13.6-5.6L20 9" />
      <path d="M20 4v5h-5" />
      <path d="M20 12a8 8 0 0 1-13.6 5.6L4 15" />
      <path d="M4 20v-5h5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5" />
      <circle cx="12" cy="8" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  camera: (
    <>
      <path d="M4.5 8.5h3l1.4-2h6.2l1.4 2H19.5A1.5 1.5 0 0 1 21 10v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5V10a1.5 1.5 0 0 1 1.5-1.5Z" />
      <circle cx="12" cy="14" r="3.2" />
    </>
  ),
  truck: (
    <>
      <path d="M3 7.5h11v8H3z" />
      <path d="M14 10.5h4.2L21 14v1.5h-7z" />
      <circle cx="7" cy="17.5" r="1.6" />
      <circle cx="17" cy="17.5" r="1.6" />
    </>
  ),
}

export function Icon({ name, className = 'od-icon i-20' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {marks[name]}
    </svg>
  )
}
