import { useState } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { ThemeSwitch } from '../../components/ui/ThemeSwitch.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { prepareOfflineStore, type OfflineStoreStatus } from '../../services/sqlite.ts'
import { supabaseConfigStatus } from '../../services/supabase.ts'

export function ProfilePage() {
  const { profile, signOut } = useAuth()
  const { customers } = usePortfolio()
  const connection = supabaseConfigStatus()
  const [offline] = useState<OfflineStoreStatus>(() => prepareOfflineStore())
  const [signingOut, setSigningOut] = useState(false)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Perfil</h1>
        <p className="mt-1 text-sm text-muted">Sesión real del vendedor.</p>
      </div>
      <div className="border border-line bg-surface px-4 py-4">
        <p className="text-lg font-semibold">{profile?.name}</p>
        <p className="text-sm text-muted">{profile?.role}</p>
        <p className="mt-2 text-sm">{profile?.email}</p>
        <p className="mt-2 text-sm text-muted">{customers.length} clientes en cartera</p>
      </div>
      <ThemeSwitch />
      <section className="flex flex-col gap-2 text-sm">
        <h2 className="font-medium">Conexión</h2>
        <p className="text-muted">{connection.message}</p>
        <p className="text-muted">{offline.reason}</p>
      </section>
      <Button
        tone="quiet"
        disabled={signingOut}
        onClick={() => {
          setSigningOut(true)
          void signOut().finally(() => setSigningOut(false))
        }}
      >
        {signingOut ? 'Saliendo…' : 'Cerrar sesión'}
      </Button>
    </div>
  )
}
