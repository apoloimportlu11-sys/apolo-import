import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { createFieldEstablishment } from '../../services/establishment.ts'
import { getSupabase } from '../../services/supabase.ts'

export function NewCustomerPage() {
  const { profile } = useAuth()
  const gps = useGps()
  const { refresh } = usePortfolio()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [zone, setZone] = useState('')
  const [city, setCity] = useState('')
  const [notes, setNotes] = useState('')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [facadeFile, setFacadeFile] = useState<File | null>(null)
  const [referenceFile, setReferenceFile] = useState<File | null>(null)
  const [facadePreview, setFacadePreview] = useState<string | null>(null)
  const [referencePreview, setReferencePreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!gps.position) return
    if (lat && lng) return
    setLat(gps.position.lat.toFixed(6))
    setLng(gps.position.lng.toFixed(6))
  }, [gps.position, lat, lng])

  useEffect(() => {
    if (!facadeFile) {
      setFacadePreview(null)
      return
    }
    const url = URL.createObjectURL(facadeFile)
    setFacadePreview(url)
    return () => URL.revokeObjectURL(url)
  }, [facadeFile])

  useEffect(() => {
    if (!referenceFile) {
      setReferencePreview(null)
      return
    }
    const url = URL.createObjectURL(referenceFile)
    setReferencePreview(url)
    return () => URL.revokeObjectURL(url)
  }, [referenceFile])

  function useCurrentGps() {
    if (!gps.position) {
      setError('Todavía no hay señal GPS. Espera un momento o escribe las coordenadas.')
      return
    }
    setLat(gps.position.lat.toFixed(6))
    setLng(gps.position.lng.toFixed(6))
    setError(null)
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const supabase = getSupabase()
    if (!supabase || !profile) return
    if (!facadeFile || !referenceFile) {
      setError('Toma las dos fotos obligatorias: fachada y referencia del local.')
      return
    }
    const latN = Number(lat)
    const lngN = Number(lng)
    setSaving(true)
    setError(null)
    try {
      const created = await createFieldEstablishment(supabase, {
        name,
        contact,
        phone,
        address,
        zone,
        city,
        notes,
        lat: latN,
        lng: lngN,
        facadePhoto: facadeFile,
        referencePhoto: referenceFile,
      })
      await refresh()
      navigate(`/clientes/${created.id}`, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el establecimiento.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div className="ap-head-left">
            <Link className="ap-iconbtn" to="/clientes" aria-label="Volver">
              <Icon name="chevronLeft" className="od-icon i-20" />
            </Link>
            <div>
              <p className="ap-eyebrow">Alta en calle</p>
              <h1 className="ap-title ap-title-sm">Nuevo establecimiento</h1>
            </div>
          </div>
        </div>
        <p className="ap-sub">
          Dos fotos obligatorias y GPS. Queda en tu cartera y aparece en el mapa de logística.
        </p>
      </header>

      <form className="ap-stack-12" onSubmit={onSubmit}>
        <PhotoSlot
          label="Foto fachada *"
          hint="Frente del local"
          preview={facadePreview}
          onPick={setFacadeFile}
        />
        <PhotoSlot
          label="Foto referencia *"
          hint="Entrada, interior o punto de venta"
          preview={referencePreview}
          onPick={setReferenceFile}
        />

        <Field label="Nombre comercial *" value={name} onChange={setName} required />
        <Field label="Dirección *" value={address} onChange={setAddress} required />
        <Field label="Contacto" value={contact} onChange={setContact} />
        <Field label="Teléfono" value={phone} onChange={setPhone} inputMode="tel" />
        <Field label="Zona / barrio" value={zone} onChange={setZone} />
        <Field label="Ciudad" value={city} onChange={setCity} />

        <div className="ap-field">
          <span className="ap-label">Ubicación GPS *</span>
          <p className="ap-sub" style={{ margin: '0 0 8px' }}>
            {gps.status === 'on'
              ? `Señal OK${gps.position ? ` · ±${Math.round(gps.position.accuracy)} m` : ''}`
              : gps.label}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input
              className="ap-input"
              inputMode="decimal"
              placeholder="Lat"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              required
            />
            <input
              className="ap-input"
              inputMode="decimal"
              placeholder="Lng"
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              required
            />
          </div>
          <button className="ap-btn ap-btn-secondary ap-btn-block" type="button" onClick={useCurrentGps} style={{ marginTop: 8 }}>
            Usar mi ubicación
          </button>
        </div>

        <div className="ap-field">
          <label className="ap-label" htmlFor="alta-notes">
            Nota
          </label>
          <textarea
            id="alta-notes"
            className="ap-textarea"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Opcional: horario, referencia de calle…"
          />
        </div>

        {error ? <p className="ap-error is-visible">{error}</p> : null}

        <button className="ap-btn ap-btn-primary ap-btn-block" type="submit" disabled={saving}>
          {saving ? 'Registrando…' : 'Registrar establecimiento'}
        </button>
      </form>
    </section>
  )
}

function PhotoSlot({
  label,
  hint,
  preview,
  onPick,
}: {
  label: string
  hint: string
  preview: string | null
  onPick: (file: File | null) => void
}) {
  return (
    <div className="ap-field">
      <span className="ap-label">{label}</span>
      <p className="ap-sub" style={{ margin: 0 }}>
        {hint}
      </p>
      {preview ? (
        <img
          src={preview}
          alt=""
          style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 16, marginTop: 8 }}
        />
      ) : null}
      <label className="ap-btn ap-btn-secondary ap-btn-block" style={{ marginTop: 8 }}>
        {preview ? 'Cambiar foto' : 'Tomar o elegir foto'}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={(e) => onPick(e.target.files?.[0] || null)}
        />
      </label>
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  inputMode,
  required,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  inputMode?: 'tel' | 'text'
  required?: boolean
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/gi, '-')
  return (
    <div className="ap-field">
      <label className="ap-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="ap-input"
        inputMode={inputMode}
        value={value}
        required={required}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}
