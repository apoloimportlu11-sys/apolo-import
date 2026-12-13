import { NavLink } from 'react-router-dom'
import { Icon, type IconName } from '../ui/Icon.tsx'

const items: { to: string; label: string; end?: boolean; icon: IconName }[] = [
  { to: '/', label: 'Ruta', end: true, icon: 'bag' },
  { to: '/recojo', label: 'Recojo', icon: 'clipboard' },
  { to: '/transporte', label: 'Transporte', icon: 'truck' },
  { to: '/jornada', label: 'Informe', icon: 'check' },
  { to: '/mapa', label: 'Mapa', icon: 'map' },
  { to: '/perfil', label: 'Perfil', icon: 'user' },
]

export function BottomNav() {
  return (
    <nav className="ap-tabbar" aria-label="Navegación principal">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) => `ap-tab${isActive ? ' is-active' : ''}`}
        >
          <Icon name={item.icon} className="od-icon i-20" />
          <span className="ap-tab-label">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
