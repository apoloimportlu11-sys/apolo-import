import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { initials, roleLabel } from '../../components/ui/initials.ts'
import { ThemeSwitch } from '../../components/ui/ThemeSwitch.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { useTheme } from '../../theme/ThemeProvider.tsx'
import { fetchSellerCoverageZones } from '../../services/coverageZones.ts'
import { prepareOfflineStore } from '../../services/sqlite.ts'
import { getSupabase, supabaseConfigStatus } from '../../services/supabase.ts'
import { StaffCardPanel } from './StaffCardPanel.tsx'

export function ProfilePage() {
  const { profile, signOut } = useAuth()
  const { customers } = usePortfolio()
  const { resolved } = useTheme()
  const connection = supabaseConfigStatus()
  const offline = prepareOfflineStore()
  const [signingOut, setSigningOut] = useState(false)
  const [coverageNames, setCoverageNames] = useState<string[]>([])

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) return
    let alive = true
    void fetchSellerCoverageZones(supabase, profile.id)
      .then((zones) => {
        if (alive) setCoverageNames(zones.map((z) => z.name))
      })
      .catch(() => {
        if (alive) setCoverageNames([])
      })
    return () => {
      alive = false
    }
  }, [profile?.id])

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div className="ap-head-left">
            <Link className="ap-iconbtn" to="/" aria-label="Volver">
              <Icon name="chevronLeft" className="od-icon i-20" />
            </Link>
            <div>
              <p className="ap-eyebrow">Cuenta y configuración</p>
              <h1 className="ap-title ap-title-sm">Perfil</h1>
            </div>
          </div>
        </div>
      </header>

      <div className="ap-card ap-pad-lg">
        <div className="ap-profile-card">
          {profile?.photoUrl ? (
            <img
              src={profile.photoUrl}
              alt=""
              style={{ width: 64, height: 64, borderRadius: 18, objectFit: 'cover' }}
            />
          ) : (
            <span className="ap-avatar lg red">{initials(profile?.name || 'Vendedor')}</span>
          )}
          <div>
            <p className="ap-profile-name">{profile?.name}</p>
            <p className="ap-profile-role">
              {roleLabel(profile?.role)} · {customers.length} clientes
            </p>
            <span className="ap-profile-id">{profile?.employeeCode || profile?.jobTitle}</span>
            {profile?.phone ? <span className="ap-profile-id">{profile.phone}</span> : null}
            <span className="ap-profile-id">
              {coverageNames.length > 0
                ? `Cobertura: ${coverageNames.join(', ')}`
                : 'Sin zona de cobertura asignada'}
            </span>
          </div>
        </div>
      </div>

      {profile?.photoUrl ? (
        <StaffCardPanel
          person={{
            name: profile.name,
            jobTitle: profile.jobTitle || roleLabel(profile.role),
            employeeCode: profile.employeeCode,
            hireDate: profile.hireDate,
            photoUrl: profile.photoUrl,
          }}
        />
      ) : null}

      <p className="ap-sec-title" style={{ marginTop: 22, marginBottom: 10 }}>
        Sincronización
      </p>
      <div className="ap-device-list">
        <div className="ap-device-row">
          <span className="ap-device-icon">
            <Icon name="wifi" className="od-icon i-16" />
          </span>
          <span className="ap-device-main">
            <span className="ap-device-label">Conexión</span>
            <span className={`ap-device-value ${connection.configured ? 'ok' : 'bad'}`}>{connection.message}</span>
          </span>
        </div>
        <div className="ap-device-row">
          <span className="ap-device-icon">
            <Icon name="sync" className="od-icon i-16" />
          </span>
          <span className="ap-device-main">
            <span className="ap-device-label">Almacén local</span>
            <span className="ap-device-value warn">{offline.reason}</span>
          </span>
        </div>
      </div>

      <p className="ap-sec-title" style={{ marginTop: 22, marginBottom: 10 }}>
        Apariencia
      </p>
      <div className="ap-card ap-pad">
        <p className="ap-setting-sub" style={{ marginBottom: 10 }}>
          Tema actual: <strong style={{ color: 'var(--ap-ink)' }}>{resolved === 'dark' ? 'Oscuro' : 'Claro'}</strong>
        </p>
        <ThemeSwitch />
      </div>

      <div className="ap-settings" style={{ marginTop: 16 }}>
        <button
          className="ap-setting danger"
          type="button"
          disabled={signingOut}
          onClick={() => {
            setSigningOut(true)
            void signOut().finally(() => setSigningOut(false))
          }}
        >
          <span className="ap-setting-icon">
            <Icon name="logout" className="od-icon i-18" />
          </span>
          <span className="ap-setting-main">
            <span className="ap-setting-title">{signingOut ? 'Saliendo…' : 'Cerrar sesión'}</span>
          </span>
          <span className="ap-chev">
            <Icon name="chevronRight" className="od-icon i-18" />
          </span>
        </button>
      </div>

      <p className="ap-fineprint" style={{ marginTop: 14 }}>
        <Icon name="info" className="od-icon i-14" />
        <span>APOLO Logística · Claro y oscuro con los mismos tokens de marca.</span>
      </p>
    </section>
  )
}
