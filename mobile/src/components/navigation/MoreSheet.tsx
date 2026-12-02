import { useEffect, useRef } from 'react'
import { NavLink } from 'react-router-dom'
import { ThemeSwitch } from '../ui/ThemeSwitch.tsx'

const links = [
  { to: '/visitas', label: 'Visitas' },
  { to: '/pedidos', label: 'Pedidos' },
  { to: '/historial', label: 'Historial' },
  { to: '/perfil', label: 'Perfil' },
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
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-[color-mix(in_srgb,var(--graphite)_72%,transparent)]">
      <button type="button" className="absolute inset-0" aria-label="Cerrar menú" onClick={onClose} />
      <div
        id="more-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="more-title"
        className="relative z-10 w-full max-w-md border border-line bg-bg px-4 pt-4"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="more-title" className="text-lg font-semibold tracking-tight">
            Más
          </h2>
          <button ref={closeRef} type="button" className="min-h-11 px-3 text-sm" onClick={onClose}>
            Cerrar
          </button>
        </div>
        <ul className="border-t border-line">
          {links.map((link) => (
            <li key={link.to} className="border-b border-line">
              <NavLink
                to={link.to}
                className="flex min-h-12 items-center text-base"
                onClick={onClose}
              >
                {link.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="mt-5">
          <ThemeSwitch />
        </div>
      </div>
    </div>
  )
}
