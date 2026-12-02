import { NavLink, useLocation } from 'react-router-dom'

const items = [
  { to: '/', label: 'Inicio', end: true },
  { to: '/mapa', label: 'Mapa', end: false },
  { to: '/clientes', label: 'Clientes', end: false },
]

const morePaths = ['/visitas', '/pedidos', '/historial', '/perfil']

export function BottomNav({ moreOpen, onMore }: { moreOpen: boolean; onMore: () => void }) {
  const { pathname } = useLocation()
  const moreActive = moreOpen || morePaths.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  return (
    <nav
      className="shrink-0 border-t border-line bg-bg"
      aria-label="Principal"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="grid grid-cols-4">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex min-h-14 flex-col items-center justify-center text-sm ${
                isActive ? 'text-ink' : 'text-muted'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`mb-1 h-1 w-6 ${isActive ? 'bg-accent' : 'bg-transparent'}`} />
                {item.label}
              </>
            )}
          </NavLink>
        ))}
        <button
          type="button"
          className={`flex min-h-14 flex-col items-center justify-center text-sm ${
            moreActive ? 'text-ink' : 'text-muted'
          }`}
          aria-expanded={moreOpen}
          aria-controls="more-sheet"
          onClick={onMore}
        >
          <span className={`mb-1 h-1 w-6 ${moreActive ? 'bg-accent' : 'bg-transparent'}`} />
          Más
        </button>
      </div>
    </nav>
  )
}
