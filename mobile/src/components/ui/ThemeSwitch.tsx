import { useTheme, type ThemeChoice } from '../../theme/ThemeProvider.tsx'

const options: { id: ThemeChoice; label: string }[] = [
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Oscuro' },
  { id: 'system', label: 'Sistema' },
]

export function ThemeSwitch() {
  const { choice, setChoice } = useTheme()
  return (
    <div role="radiogroup" aria-label="Tema" className="ap-seg">
      {options.map((option) => (
        <label key={option.id}>
          <input
            type="radio"
            name="theme"
            checked={choice === option.id}
            onChange={() => setChoice(option.id)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  )
}
