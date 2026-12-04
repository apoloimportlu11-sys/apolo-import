'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useTheme } from '@/components/theme-provider'
import { Toaster as Sonner, ToasterProps } from 'sonner'
import { ADMIN_THEME_EVENT, readAdminThemeChoice, resolveAdminTheme, type AdminThemeChoice } from '@/lib/admin-theme'

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme()
  const pathname = usePathname()
  const onAdmin = pathname === '/admin' || pathname.startsWith('/admin/')
  const onLogistics =
    pathname === '/logistica' || pathname.startsWith('/logistica/')
  const [adminTheme, setAdminTheme] = useState<'light' | 'dark'>('light')

  useEffect(() => {
    if (!onAdmin) return
    const sync = () => setAdminTheme(resolveAdminTheme(readAdminThemeChoice()))
    sync()
    const onChoice = (event: Event) => {
      const choice = (event as CustomEvent<AdminThemeChoice>).detail
      if (choice) setAdminTheme(resolveAdminTheme(choice))
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onSystem = () => {
      if (readAdminThemeChoice() === 'system') sync()
    }
    window.addEventListener(ADMIN_THEME_EVENT, onChoice)
    media.addEventListener('change', onSystem)
    return () => {
      window.removeEventListener(ADMIN_THEME_EVENT, onChoice)
      media.removeEventListener('change', onSystem)
    }
  }, [onAdmin])

  const surfaceTheme = onAdmin ? adminTheme : theme
  const toastBg = onAdmin
    ? 'var(--admin-surface)'
    : onLogistics
      ? 'var(--logistica-surface)'
      : 'var(--popover)'
  const toastText = onAdmin
    ? 'var(--admin-ink)'
    : onLogistics
      ? 'var(--logistica-ink)'
      : 'var(--popover-foreground)'
  const toastBorder = onAdmin
    ? 'var(--admin-line)'
    : onLogistics
      ? 'var(--logistica-line)'
      : 'var(--border)'

  return (
    <Sonner
      theme={surfaceTheme as ToasterProps['theme']}
      className="toaster group"
      position="top-right"
      expand
      visibleToasts={4}
      gap={12}
      offset={18}
      style={
        {
          '--normal-bg': toastBg,
          '--normal-text': toastText,
          '--normal-border': toastBorder,
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: 'border shadow-xl',
          title: 'font-semibold',
          description: 'opacity-90',
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
