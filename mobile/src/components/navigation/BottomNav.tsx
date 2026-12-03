import { NavLink } from 'react-router-dom'
import { Icon, type IconName } from '../ui/Icon.tsx'

const items: { to: string; label: string; end?: boolean; icon: IconName }[] = [
  { to: '/', label: 'Inicio', end: true, icon: 'home' },
  { to: '/clientes', label: 'Clientes', icon: 'users' },
  { to: '/mapa', label: 'Mapa', icon: 'map' },
  { to: '/visitas', label: 'Visitas', icon: 'clipboard' },
  { to: '/pedidos', label: 'Pedidos', icon: 'bag' },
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
