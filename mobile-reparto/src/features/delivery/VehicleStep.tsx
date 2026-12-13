import { useState } from 'react'
import { Icon } from '../../components/ui/Icon.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { getSupabase } from '../../services/supabase.ts'
import { normalizePlate, saveVehicle, type DriverTodayRoute } from '../../services/delivery.ts'

export function VehicleStep({
  route,
  onDone,
}: {
  route: DriverTodayRoute
  onDone: () => void
}) {
  const [plate, setPlate] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function onFile(next: File | null) {
    setFile(next)
    if (next) setError(null)
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current)
      return next ? URL.createObjectURL(next) : null
    })
  }

  async function onSave() {
    const normalized = normalizePlate(plate)
    if (normalized.length < 5 || normalized.length > 8) {
      setError('Escribe la placa: entre 5 y 8 letras o números.')
      return
    }
    if (!file) {
      setError('Toma una foto del vehículo.')
      return
    }
    const supabase = getSupabase()
    if (!supabase) return
    setSaving(true)
    setError(null)
    try {
      await saveVehicle(supabase, { routeId: route.id, plate: normalized, file })
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el transporte')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="ap-form-card">
      <h2 className="ap-form-card-title">Transporte</h2>
      <p className="ap-sub" style={{ marginTop: 0 }}>
        Cuando ya tengas cómo movilizarte, registra la placa y una foto del vehículo. Después se abren las paradas.
      </p>

      <Field
        label="Placa"
        value={plate}
        onChange={(e) => {
          setPlate(e.target.value.toUpperCase())
          setError(null)
        }}
        placeholder="ABC123"
        autoCapitalize="characters"
        required
      />

      <div className="ap-field">
        <p className="ap-label">
          Foto del vehículo <span aria-hidden="true">*</span>
        </p>
        <div className="ap-photo-grid">
          <label className="ap-photo-add">
            <Icon name="camera" className="od-icon i-20" />
            <span>{file ? 'Cambiar' : 'Tomar foto'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={(e) => onFile(e.target.files?.[0] || null)}
            />
          </label>
          {preview ? (
            <div className="ap-photo-thumb">
              <img src={preview} alt="Vehículo" />
            </div>
          ) : null}
        </div>
      </div>

      {error ? (
        <p className="ap-error is-visible" role="alert">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        className="ap-btn ap-btn-primary ap-btn-block"
        disabled={saving}
        onClick={() => void onSave()}
      >
        {saving ? 'Guardando…' : 'Registrar transporte'}
      </button>
    </div>
  )
}
