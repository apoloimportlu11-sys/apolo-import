import { useTheme, type ThemeChoice } from '../../theme/ThemeProvider.tsx'

const options: { id: ThemeChoice; label: string }[] = [
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Oscuro' },
  { id: 'system', label: 'Sistema' },
]

export function ThemeSwitch() {
  const { choice, setChoice } = useTheme()
  return (
    <div role="radiogroup" aria-label="Tema" className="grid grid-cols-3 border border-line">
      {options.map((option) => {
        const selected = choice === option.id
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`min-h-11 text-sm ${selected ? 'bg-graphite text-white' : 'bg-bg text-ink'}`}
            onClick={() => setChoice(option.id)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
