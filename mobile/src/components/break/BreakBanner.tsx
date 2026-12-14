import { useBreak } from '../../hooks/useBreak.tsx'
import { formatCountdown } from './format.ts'

/** Franja fija en todas las pantallas mientras el vendedor está en receso. */
export function BreakBanner() {
  const brk = useBreak()
  if (!brk.active) return null
  const overdue = brk.remainingMs < 0
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '8px 14px',
        background: overdue ? 'var(--ap-red)' : '#B45309',
        color: '#fff',
        fontSize: 13,
        fontWeight: 600,
      }}
    >
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>
        {overdue
          ? `Receso excedido +${formatCountdown(-brk.remainingMs)}`
          : `En receso · quedan ${formatCountdown(brk.remainingMs)}`}
      </span>
      <button
        type="button"
        disabled={brk.busy}
        onClick={() => void brk.end()}
        style={{
          background: '#fff',
          color: '#171A20',
          border: 0,
          borderRadius: 999,
          padding: '6px 12px',
          fontWeight: 700,
          fontSize: 12,
        }}
      >
        {brk.busy ? '…' : 'Terminar'}
      </button>
    </div>
  )
}
