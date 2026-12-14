import { useEffect, useRef } from 'react'
import { NavLink } from 'react-router-dom'
import { Icon, type IconName } from '../ui/Icon.tsx'
import { ThemeSwitch } from '../ui/ThemeSwitch.tsx'

const links: { to: string; label: string; icon: IconName }[] = [
  { to: '/recorrido', label: 'Mi recorrido', icon: 'navigation' },
  { to: '/visitas', label: 'Visitas', icon: 'clipboard' },
  { to: '/pedidos', label: 'Pedidos', icon: 'bag' },
  { to: '/reparto', label: 'Reparto', icon: 'bag' },
  { to: '/historial', label: 'Actividad', icon: 'clock' },
  { to: '/perfil', label: 'Perfil', icon: 'user' },
]

export function MoreSheet({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="ap-scrim" style={{ position: 'fixed', display: 'flex', alignItems: 'flex-end' }}>
      <button type="button" className="absolute inset-0" aria-label="Cerrar menú" onClick={onClose} />
      <div
        className="ap-sheet"
        role="dialog"
        aria-modal="true"
        style={{ position: 'relative', width: '100%', maxWidth: '28rem', margin: '0 auto' }}
      >
        <div className="ap-sheet-head">
          <div>
            <p className="ap-sheet-title">Más</p>
          </div>
          <button ref={closeRef} className="ap-iconbtn" type="button" onClick={onClose} aria-label="Cerrar">
            <Icon name="x" className="od-icon i-18" />
          </button>
        </div>
        <div className="ap-sheet-body">
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {links.map((link) => (
              <li key={link.to}>
                <NavLink className="ap-setting" to={link.to} onClick={onClose}>
                  <span className="ap-setting-icon">
                    <Icon name={link.icon} className="od-icon i-18" />
                  </span>
                  <span className="ap-setting-main">
                    <span className="ap-setting-title">{link.label}</span>
                  </span>
                  <span className="ap-chev">
                    <Icon name="chevronRight" className="od-icon i-18" />
                  </span>
                </NavLink>
              </li>
            ))}
          </ul>
          <div style={{ marginTop: 16 }}>
            <ThemeSwitch />
          </div>
        </div>
      </div>
    </div>
  )
}
