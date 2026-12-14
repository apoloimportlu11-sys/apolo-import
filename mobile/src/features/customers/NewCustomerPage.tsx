import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { PhotoField } from '../../components/ui/PhotoField.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useFormDraft } from '../../hooks/useFormDraft.ts'
import { useGps } from '../../hooks/useGps.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { createFieldEstablishment, findNearbyEstablishment } from '../../services/establishment.ts'
import { PRESENCE_RADIUS_METERS, haversineMeters } from '../../services/geo.ts'
import { reverseGeocode } from '../../services/reverseGeocode.ts'
import { getSupabase } from '../../services/supabase.ts'

/** El GPS debe tener ±25 m o mejor para fijar el local (mismo radio que visitas y pedidos). */
const WEAK_ACCURACY_METERS = PRESENCE_RADIUS_METERS

type GeoState = 'idle' | 'locating' | 'resolving' | 'ready' | 'nogps'
type GeoSource = 'gps' | 'manual'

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
  const [accuracy, setAccuracy] = useState<number | null>(null)
  const [geoDisplayName, setGeoDisplayName] = useState('')
  const [geoSource, setGeoSource] = useState<GeoSource>('gps')
  const [geoState, setGeoState] = useState<GeoState>('idle')
  const [geoNote, setGeoNote] = useState<string | null>(null)
  const [editCoords, setEditCoords] = useState(false)
  const [facadeFile, setFacadeFile] = useState<File | null>(null)
  const [referenceFile, setReferenceFile] = useState<File | null>(null)
  /** Si un intento anterior ya creó el local, el reintento no lo duplica. */
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const locateRequest = useRef(0)
  const autoRan = useRef(false)

  const dirty = Boolean(
    name.trim() ||
      contact.trim() ||
      phone.trim() ||
      notes.trim() ||
      facadeFile ||
      referenceFile ||
      createdId,
  )

  const snapshot = useMemo(
    () => ({
      fields: {
        name,
        contact,
        phone,
        address,
        zone,
        city,
        notes,
        lat,
        lng,
        accuracy,
        geoDisplayName,
        geoSource,
        createdId,
      },
      files: { facade: facadeFile, reference: referenceFile },
    }),
    [
      name,
      contact,
      phone,
      address,
      zone,
      city,
      notes,
      lat,
      lng,
      accuracy,
      geoDisplayName,
      geoSource,
      createdId,
      facadeFile,
      referenceFile,
    ],
  )

  const draft = useFormDraft({
    draftKey: profile ? `alta:${profile.id}` : null,
    snapshot,
    dirty,
    onRestore: (saved) => {
      const f = saved.fields
      const text = (key: string) => (typeof f[key] === 'string' ? (f[key] as string) : '')
      setName(text('name'))
      setContact(text('contact'))
      setPhone(text('phone'))
      setAddress(text('address'))
      setZone(text('zone'))
      setCity(text('city'))
      setNotes(text('notes'))
      setLat(text('lat'))
      setLng(text('lng'))
      setAccuracy(typeof f.accuracy === 'number' ? f.accuracy : null)
      setGeoDisplayName(text('geoDisplayName'))
      setGeoSource(f.geoSource === 'manual' ? 'manual' : 'gps')
      setCreatedId(typeof f.createdId === 'string' ? f.createdId : null)
      const facade = saved.files?.facade
      const reference = saved.files?.reference
      setFacadeFile(facade instanceof File ? facade : null)
      setReferenceFile(reference instanceof File ? reference : null)
      if (text('lat') && text('lng')) setGeoState('ready')
    },
  })

  /** Toma el GPS y, con red, rellena dirección / zona / ciudad. */
  const locate = useCallback(
    async (overwrite: boolean) => {
      const request = ++locateRequest.current
      setGeoNote(null)
      setGeoState('locating')
      const fix = (await gps.refreshNow({ targetAccuracy: PRESENCE_RADIUS_METERS })) ?? gps.position
      if (request !== locateRequest.current) return
      if (!fix) {
        setGeoState('nogps')
        setGeoNote('Sin señal de GPS. Activa la ubicación del teléfono y vuelve a intentar.')
        return
      }
      setLat(fix.lat.toFixed(6))
      setLng(fix.lng.toFixed(6))
      setAccuracy(fix.accuracy)
      setGeoSource('gps')
      setEditCoords(false)

      setGeoState('resolving')
      const found = await reverseGeocode(fix.lat, fix.lng)
      if (request !== locateRequest.current) return
      if (found) {
        // Sin pisar lo que el vendedor ya escribió, salvo que pida actualizar.
        const merge = (next: string) => (prev: string) => (overwrite || !prev.trim() ? next || prev : prev)
        setAddress(merge(found.address))
        setZone(merge(found.zone))
        setCity(merge(found.city))
        setGeoDisplayName(found.displayName)
      } else {
        setGeoNote(
          'No se pudo leer la dirección (¿sin internet?). Se guardará con tus coordenadas GPS; puedes escribirla si quieres.',
        )
      }
      setGeoState('ready')
    },
    [gps],
  )

  // Al abrir la pantalla: ubicación + dirección automáticas (después de restaurar el borrador).
  useEffect(() => {
    if (!draft.ready || autoRan.current) return
    autoRan.current = true
    if (lat && lng) return
    void locate(false)
  }, [draft.ready, lat, lng, locate])

  // Si el GPS llega tarde, completar solo.
  useEffect(() => {
    if (geoState === 'nogps' && gps.position && !lat && !lng) void locate(false)
  }, [geoState, gps.position, lat, lng, locate])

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
    if (!lat || !lng || !Number.isFinite(latN) || !Number.isFinite(lngN)) {
      setError('Falta la ubicación. Toca «Actualizar ubicación» o espera la señal GPS.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      // Verificación fresca: debes estar en el punto (≤ 25 m) con un GPS preciso.
      const fix = (await gps.refreshNow({ targetAccuracy: PRESENCE_RADIUS_METERS })) ?? gps.position
      if (!fix) {
        setError('Sin señal de GPS. Activa la ubicación del teléfono y vuelve a intentar.')
        return
      }
      if (fix.accuracy > PRESENCE_RADIUS_METERS) {
        setAccuracy(fix.accuracy)
        setError(
          `Tu GPS tiene ±${Math.round(fix.accuracy)} m y se exige ±${PRESENCE_RADIUS_METERS} m o menos. Sal a cielo abierto, espera unos segundos y vuelve a tocar «Registrar».`,
        )
        return
      }
      const away = haversineMeters(fix, { lat: latN, lng: lngN })
      if (Number.isFinite(away) && away > PRESENCE_RADIUS_METERS) {
        setError(
          `La ubicación fijada está a ~${Math.round(away)} m de donde estás. Debes estar en el local (máx. ${PRESENCE_RADIUS_METERS} m): toca «Actualizar ubicación y dirección».`,
        )
        return
      }
      if (!createdId) {
        const near = await findNearbyEstablishment(supabase, latN, lngN, PRESENCE_RADIUS_METERS)
        if (near) {
          setError(
            `Ya existe «${near.name}» a ${near.distanceMeters} m de este punto (máx. ${PRESENCE_RADIUS_METERS} m entre locales). Revisa tu cartera o la lista de clientes antes de duplicarlo.`,
          )
          return
        }
      }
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
        accuracyM: fix.accuracy,
        geoSource,
        geoDisplayName: geoDisplayName || null,
        existingCustomerId: createdId,
        onCustomerCreated: setCreatedId,
      })
      await draft.clear()
      await refresh()
      navigate(`/clientes/${created.id}`, { replace: true })
    } catch (err) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      const message = err instanceof Error ? err.message : ''
      setError(
        offline || /failed to fetch|network|load failed/i.test(message)
          ? 'Sin conexión. Tus datos y fotos quedaron guardados en el teléfono; vuelve a tocar «Registrar» cuando tengas señal.'
          : message || 'No se pudo registrar el establecimiento.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function discardDraft() {
    await draft.discard()
    locateRequest.current += 1
    setName('')
    setContact('')
    setPhone('')
    setAddress('')
    setZone('')
    setCity('')
    setNotes('')
    setLat('')
    setLng('')
    setAccuracy(null)
    setGeoDisplayName('')
    setFacadeFile(null)
    setReferenceFile(null)
    setCreatedId(null)
    setError(null)
    void locate(false)
  }

  const busyGeo = geoState === 'locating' || geoState === 'resolving'
  const hasCoords = Boolean(lat && lng)
  const weak = accuracy != null && accuracy > WEAK_ACCURACY_METERS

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
          Nombre y dos fotos. La ubicación y la dirección se toman de tu GPS. Queda en tu cartera y
          aparece en el mapa de logística.
        </p>
      </header>

      {draft.restored ? (
        <div className="ap-offline" style={{ margin: '0 0 12px', justifyContent: 'space-between', gap: 8 }}>
          <span>Recuperamos lo que estabas registrando.</span>
          <button type="button" className="ap-linkbtn" onClick={() => void discardDraft()}>
            Descartar
          </button>
        </div>
      ) : null}

      <form className="ap-stack-12" onSubmit={onSubmit}>
        <div className="ap-card ap-pad">
          <p className="ap-eyebrow">Ubicación GPS</p>
          <p className="ap-list-title" style={{ marginTop: 4 }}>
            {busyGeo
              ? geoState === 'locating'
                ? 'Obteniendo tu ubicación…'
                : 'Obteniendo la dirección de tu ubicación…'
              : hasCoords
                ? address || 'Ubicación fijada'
                : 'Sin ubicación todavía'}
          </p>
          {hasCoords ? (
            <p className="ap-list-sub" style={{ marginTop: 4 }}>
              {[zone, city].filter(Boolean).join(' · ')}
              {zone || city ? ' · ' : ''}
              {lat}, {lng}
              {accuracy != null ? ` · ±${Math.round(accuracy)} m` : ''}
            </p>
          ) : (
            <p className="ap-list-sub" style={{ marginTop: 4 }}>
              {gps.status === 'denied' ? 'Permiso de ubicación denegado.' : gps.label}
            </p>
          )}
          {weak ? (
            <p className="ap-error is-visible" style={{ marginTop: 8 }}>
              La precisión es baja (±{Math.round(accuracy ?? 0)} m). Sal a cielo abierto, espera unos
              segundos y toca «Actualizar ubicación». Se exige ±{PRESENCE_RADIUS_METERS} m o menos para registrar.
            </p>
          ) : null}
          {geoNote ? (
            <p className="ap-list-sub" style={{ marginTop: 8 }}>
              {geoNote}
            </p>
          ) : null}
          <button
            className="ap-btn ap-btn-primary ap-btn-block"
            type="button"
            style={{ marginTop: 10 }}
            disabled={busyGeo}
            onClick={() => void locate(true)}
          >
            {busyGeo ? 'Buscando…' : hasCoords ? 'Actualizar ubicación y dirección' : 'Usar mi ubicación y dirección'}
          </button>
          <button
            type="button"
            className="ap-linkbtn"
            style={{ marginTop: 8 }}
            onClick={() => setEditCoords((v) => !v)}
          >
            {editCoords ? 'Ocultar coordenadas' : 'Editar coordenadas manualmente'}
          </button>
          {editCoords ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
              <input
                className="ap-input"
                inputMode="decimal"
                placeholder="Lat"
                value={lat}
                onChange={(e) => {
                  setLat(e.target.value)
                  setGeoSource('manual')
                }}
              />
              <input
                className="ap-input"
                inputMode="decimal"
                placeholder="Lng"
                value={lng}
                onChange={(e) => {
                  setLng(e.target.value)
                  setGeoSource('manual')
                }}
              />
            </div>
          ) : null}
        </div>

        <PhotoField
          slotId="alta:fachada"
          label="Foto fachada *"
          hint="Frente del local"
          value={facadeFile}
          onChange={setFacadeFile}
        />
        <PhotoField
          slotId="alta:referencia"
          label="Foto referencia *"
          hint="Entrada, interior o punto de venta"
          value={referenceFile}
          onChange={setReferenceFile}
        />

        <Field label="Nombre comercial *" value={name} onChange={setName} required />
        <Field
          label="Dirección (automática, puedes corregirla)"
          value={address}
          onChange={setAddress}
          placeholder="Se llena con tu GPS"
        />
        <Field label="Contacto" value={contact} onChange={setContact} />
        <Field label="Teléfono" value={phone} onChange={setPhone} inputMode="tel" />
        <Field label="Zona / barrio" value={zone} onChange={setZone} />
        <Field label="Ciudad" value={city} onChange={setCity} />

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

        <button
          className="ap-btn ap-btn-primary ap-btn-block"
          type="submit"
          disabled={saving || busyGeo}
        >
          {saving ? 'Registrando…' : 'Registrar establecimiento'}
        </button>
      </form>
    </section>
  )
}

function Field({
  label,
  value,
  onChange,
  inputMode,
  required,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  inputMode?: 'tel' | 'text'
  required?: boolean
  placeholder?: string
}) {
  const id = `alta-${label.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}`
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
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}
