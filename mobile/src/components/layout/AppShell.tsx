import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { LoadingState } from '../feedback/Status.tsx'
import { BottomNav } from '../navigation/BottomNav.tsx'
import { MoreSheet } from '../navigation/MoreSheet.tsx'
import { FictionMark } from '../ui/Panel.tsx'

export function AppShell() {
  const location = useLocation()
  const { profile } = useAuth()
  const { loading: portfolioLoading } = usePortfolio()
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    setMoreOpen(false)
  }, [location.pathname])

  return (
    <div className="min-h-dvh bg-bg text-ink">
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col">
        <header className="shrink-0 bg-graphite text-white" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-stretch">
            <span className="w-1.5 bg-primary" aria-hidden="true" />
            <div className="flex flex-1 items-end justify-between gap-3 px-4 py-4">
              <div>
                <p className="text-xl font-semibold tracking-tight">Apolo</p>
                <p className="text-sm text-white/80">Vendedor</p>
              </div>
              {profile ? (
                <p className="border border-accent px-2 py-1 text-xs font-medium text-accent">
                  Cartera real
                </p>
              ) : (
                <FictionMark onDark />
              )}
            </div>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto px-4 py-5">
          {portfolioLoading ? <LoadingState label="Cargando tu cartera" /> : <Outlet />}
        </main>
        <BottomNav moreOpen={moreOpen} onMore={() => setMoreOpen((open) => !open)} />
      </div>
      {moreOpen ? <MoreSheet onClose={() => setMoreOpen(false)} /> : null}
    </div>
  )
}
