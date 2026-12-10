export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters = `${parts[0]?.[0] ?? ''}${parts.length > 1 ? (parts[1]?.[0] ?? '') : ''}`
  return letters.toUpperCase() || '—'
}

export function roleLabel(role: string | undefined) {
  if (role === 'vendor') return 'Vendedor'
  if (role === 'supervisor') return 'Supervisor'
  if (role === 'admin') return 'Admin'
  if (role === 'repartidor') return 'Repartidor'
  return role || 'Vendedor'
}
