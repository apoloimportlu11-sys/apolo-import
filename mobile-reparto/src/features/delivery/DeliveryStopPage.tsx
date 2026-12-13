import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { Field, TextAreaField } from '../../components/ui/Field.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { getSupabase } from '../../services/supabase.ts'
import {
  canCloseStopAtLocation,
  closeStopDelivery,
  DELIVERY_RADIUS_METERS,
  fetchStopDetail,
  listDeliveryEvidences,
  routeNeedsPickup,
  routeNeedsVehicle,
  signedDeliveryEvidenceUrl,
  uploadDeliveryEvidence,
  type CollectionMethod,
  type DriverRouteStop,
  type DriverTodayRoute,
} from '../../services/delivery.ts'

type Mode = 'view' | 'entrega' | 'rebote'

const COLLECTION_OPTIONS: { value: CollectionMethod; label: string }[] = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'yape', label: 'Yape' },
  { value: 'transferencia', label: 'Transfer.' },
]

const COLLECTION_EXTRA: { value: CollectionMethod; label: string }[] = [
  { value: 'iap', label: 'IAP' },
  { value: 'ninguno', label: 'Sin cobro' },
]

const RELATION_OPTIONS = [
  { value: 'dueño', label: 'Dueño' },
  { value: 'encargado', label: 'Encargado' },
  { value: 'otro', label: 'Otro' },
]

export function DeliveryStopPage() {
  const { stopId } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { position: gpsPosition, status: gpsStatus, label: gpsLabel } = useGps()
  const [route, setRoute] = useState<DriverTodayRoute | null>(null)
  const [stop, setStop] = useState<DriverRouteStop | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('view')
  const [saving, setSaving] = useState(false)
  const [photos, setPhotos] = useState<File[]>([])
  const [existingUrls, setExistingUrls] = useState<string[]>([])

  const [receivedByName, setReceivedByName] = useState('')
  const [receivedByDoc, setReceivedByDoc] = useState('')
  const [receivedByRelation, setReceivedByRelation] = useState('encargado')
  const [collectionMethod, setCollectionMethod] = useState<CollectionMethod>('efectivo')
  const [collectionAmount, setCollectionAmount] = useState('')
  const [partial, setPartial] = useState(false)
  const [bounceReason, setBounceReason] = useState('')
  const [podNotes, setPodNotes] = useState('')

  const open = stop?.status === 'pendiente' || stop?.status === 'en_camino'

  useEffect(() => {
    if (!route) return
    if (routeNeedsPickup(route) || routeNeedsVehicle(route)) {
      navigate('/', { replace: true })
    }
  }, [route, navigate])

  const arrival = useMemo(
    () =>
      canCloseStopAtLocation(gpsPosition, {
        lat: stop?.lat ?? null,
        lng: stop?.lng ?? null,
      }),
    [gpsPosition, stop?.lat, stop?.lng],
  )

  const load = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id || !stopId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const detail = await fetchStopDetail(supabase, stopId, profile.id)
      if (!detail) {
        setError('Parada no encontrada en tu ruta de hoy')
        setStop(null)
        setRoute(null)
        return
      }
      setRoute(detail.route)
      setStop(detail.stop)
      setError(null)
      setPodNotes(detail.stop.podNotes || '')
      setReceivedByName(detail.stop.receivedByName || '')
      setReceivedByDoc(detail.stop.receivedByDoc || '')
      setReceivedByRelation(detail.stop.receivedByRelation || 'encargado')
      setCollectionMethod(detail.stop.collectionMethod || 'efectivo')
      setCollectionAmount(
        detail.stop.collectionAmount != null ? String(detail.stop.collectionAmount) : '',
      )
      setBounceReason(detail.stop.bounceReason || '')

      const evidences = await listDeliveryEvidences(supabase, stopId)
      const urls: string[] = []
      for (const ev of evidences) {
        try {
          urls.push(await signedDeliveryEvidenceUrl(supabase, String(ev.storage_path)))
        } catch {
          /* ignore signed url errors */
        }
      }
      setExistingUrls(urls)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la parada')
    } finally {
      setLoading(false)
    }
  }, [profile?.id, stopId])

  useEffect(() => {
    void load()
  }, [load])

  const previewUrls = useMemo(
    () => photos.map((file) => URL.createObjectURL(file)),
    [photos],
  )

  useEffect(() => {
    return () => {
      for (const url of previewUrls) URL.revokeObjectURL(url)
    }
  }, [previewUrls])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const supabase = getSupabase()
    if (!supabase || !profile || !stop) return

    if (mode === 'entrega') {
      if (!receivedByName.trim()) {
        setError('Indica a quién se entregó')
        return
      }
      if (photos.length < 1) {
        setError('Agrega al menos una foto de evidencia')
        return
      }
    }
    if (mode === 'rebote' && !bounceReason.trim()) {
      setError('Indica el motivo del rebote')
      return
    }

    const gate = canCloseStopAtLocation(gpsPosition, {
      lat: stop.lat,
      lng: stop.lng,
    })
    if (!gate.ok) {
      setError(gate.message || 'Acércate al establecimiento para registrar')
      return
    }

    setSaving(true)
    setError(null)
    try {
      for (const file of photos) {
        await uploadDeliveryEvidence(supabase, {
          stopId: stop.id,
          userId: profile.id,
          file,
        })
      }

      if (mode === 'entrega') {
        const amount = collectionAmount.trim()
          ? Number(collectionAmount.replace(',', '.'))
          : null
        await closeStopDelivery(supabase, {
          stopId: stop.id,
          actorId: profile.id,
          status: partial ? 'parcial' : 'entregado',
          receivedByName: receivedByName.trim(),
          receivedByDoc: receivedByDoc.trim() || null,
          receivedByRelation,
          collectionMethod,
          collectionAmount: amount,
          podNotes: podNotes.trim() || null,
          destLat: stop.lat,
          destLng: stop.lng,
        })
      } else {
        await closeStopDelivery(supabase, {
          stopId: stop.id,
          actorId: profile.id,
          status: 'fallido',
          bounceReason: bounceReason.trim(),
          podNotes: podNotes.trim() || null,
          destLat: stop.lat,
          destLng: stop.lng,
        })
      }
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <section className="ap-screen">
        <div className="ap-empty">
          <p className="ap-empty-text">Cargando parada…</p>
        </div>
      </section>
    )
  }

  if (!stop) {
    return (
      <section className="ap-screen">
        <header className="ap-head">
          <div className="ap-head-row">
            <div className="ap-head-left">
              <Link to="/" className="ap-iconbtn" aria-label="Volver">
                <Icon name="chevronLeft" className="od-icon i-20" />
              </Link>
              <h1 className="ap-title ap-title-sm">Parada</h1>
            </div>
          </div>
        </header>
        <div className="ap-empty">
          <p className="ap-empty-title">No encontrada</p>
          <p className="ap-empty-text">{error || 'Esta parada no está en tu ruta.'}</p>
        </div>
      </section>
    )
  }

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div className="ap-head-left">
            <Link to="/" className="ap-iconbtn" aria-label="Volver">
              <Icon name="chevronLeft" className="od-icon i-20" />
            </Link>
            <div>
              <p className="ap-eyebrow">
                Stop {String(stop.sequence).padStart(2, '0')}
                {route ? ` · ${route.code}` : ''}
              </p>
              <h1 className="ap-title ap-title-sm">{stop.clientName}</h1>
              <p className="ap-sub">
                {stop.orderCode || 'Pedido'}
                {stop.city ? ` · ${stop.city}` : ''}
              </p>
            </div>
          </div>
        </div>
      </header>

      {error ? (
        <p className="ap-error is-visible" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </p>
      ) : null}

      <div className="ap-panel ap-panel-pad" style={{ marginBottom: 14 }}>
        {stop.address ? <p className="ap-list-title">{stop.address}</p> : null}
        {stop.phone ? <p className="ap-list-sub" style={{ marginTop: 4 }}>Tel. {stop.phone}</p> : null}
        <div className="ap-stop-actions">
          {stop.lat != null && stop.lng != null ? (
            <>
              <Link
                className="ap-btn ap-btn-primary ap-btn-sm"
                to={`/mapa/navegar?lat=${stop.lat}&lng=${stop.lng}&label=${encodeURIComponent(stop.clientName)}`}
              >
                <Icon name="navigation" className="od-icon i-16" /> Navegar
              </Link>
              <Link className="ap-btn ap-btn-secondary ap-btn-sm" to="/mapa">
                <Icon name="map" className="od-icon i-16" /> Mapa
              </Link>
            </>
          ) : (
            <p className="ap-sub" style={{ margin: 0, gridColumn: '1 / -1' }}>
              Sin GPS del local: logística debe geocodificarlo antes de registrar.
            </p>
          )}
        </div>
      </div>

      <div className="ap-panel ap-panel-pad" style={{ marginBottom: 14 }}>
        <div className="ap-panel-head">
          <p className="ap-panel-title">Productos</p>
          <span className="ap-list-sub">{stop.lines.length} ítems</span>
        </div>
        {stop.lines.length === 0 ? (
          <p className="ap-sub" style={{ margin: 0 }}>
            Sin líneas visibles (revisa permisos SQL 021).
          </p>
        ) : (
          <ul className="ap-product-list">
            {stop.lines.map((line) => (
              <li key={line.id} className="ap-product-row">
                <div>
                  <p className="ap-product-name">{line.productName}</p>
                  {line.unit ? <p className="ap-product-meta">{line.unit}</p> : null}
                </div>
                <span className="ap-product-qty">×{line.quantity}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(existingUrls.length > 0 || previewUrls.length > 0) && mode === 'view' ? (
        <div className="ap-photo-grid" style={{ marginBottom: 14 }}>
          {existingUrls.map((url) => (
            <div key={url} className="ap-photo-thumb">
              <img src={url} alt="Evidencia" />
            </div>
          ))}
        </div>
      ) : null}

      {open ? (
        <div className={`ap-presence ${arrival.ok ? 'is-ok' : 'is-wait'}`}>
          <div className="ap-presence-row">
            <div className="ap-presence-icon" aria-hidden="true">
              <Icon name={arrival.ok ? 'check' : 'alert'} className="od-icon i-18" />
            </div>
            <div>
              <p className="ap-presence-title">
                {arrival.ok ? 'Dentro del local' : 'Acércate para registrar'}
              </p>
              <p className="ap-presence-meta">
                {gpsLabel}
                {arrival.meters != null ? ` · ~${arrival.meters} m` : ''}
                {` · radio ${DELIVERY_RADIUS_METERS} m`}
              </p>
              {!arrival.ok ? (
                <p className="ap-presence-meta">
                  {arrival.message ||
                    (gpsStatus !== 'on'
                      ? 'Esperando GPS…'
                      : 'El formulario se habilita al llegar.')}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {!open ? (
        <div className="ap-panel ap-panel-pad">
          <p className="ap-panel-title" style={{ marginBottom: 8 }}>
            Cierre registrado
          </p>
          <p className="ap-sub" style={{ marginTop: 0 }}>
            Estado: <strong>{stop.status}</strong>
          </p>
          {stop.receivedByName ? <p className="ap-sub">Recibió: {stop.receivedByName}</p> : null}
          {stop.collectionMethod ? <p className="ap-sub">Cobro: {stop.collectionMethod}</p> : null}
          {stop.bounceReason ? <p className="ap-sub">Rebote: {stop.bounceReason}</p> : null}
        </div>
      ) : mode === 'view' ? (
        <div className="ap-action-stack">
          <button
            type="button"
            className="ap-btn ap-btn-primary ap-btn-block"
            disabled={!arrival.ok}
            onClick={() => setMode('entrega')}
          >
            Registrar entrega
          </button>
          <button
            type="button"
            className="ap-btn ap-btn-secondary ap-btn-block"
            disabled={!arrival.ok}
            onClick={() => setMode('rebote')}
          >
            Registrar rebote
          </button>
        </div>
      ) : (
        <form className="ap-form-card" onSubmit={(e) => void onSubmit(e)}>
          <div className="ap-panel-head" style={{ marginBottom: 0 }}>
            <h2 className="ap-form-card-title">
              {mode === 'entrega' ? 'Prueba de entrega' : 'Registrar rebote'}
            </h2>
            <button
              type="button"
              className="ap-btn ap-btn-ghost ap-btn-sm"
              onClick={() => {
                setMode('view')
                setPhotos([])
                setError(null)
              }}
            >
              Cancelar
            </button>
          </div>

          {mode === 'entrega' ? (
            <>
              <Field
                label="¿A quién se entregó?"
                value={receivedByName}
                onChange={(e) => setReceivedByName(e.target.value)}
                required
                placeholder="Nombre del receptor"
                autoComplete="name"
              />
              <Field
                label="DNI / documento"
                hint="Opcional"
                value={receivedByDoc}
                onChange={(e) => setReceivedByDoc(e.target.value)}
                inputMode="numeric"
                placeholder="12345678"
              />

              <div className="ap-field">
                <p className="ap-label">Relación</p>
                <div className="ap-seg" role="radiogroup" aria-label="Relación">
                  {RELATION_OPTIONS.map((opt) => (
                    <label key={opt.value}>
                      <input
                        type="radio"
                        name="relation"
                        value={opt.value}
                        checked={receivedByRelation === opt.value}
                        onChange={() => setReceivedByRelation(opt.value)}
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="ap-field">
                <p className="ap-label">Método de cobro</p>
                <div className="ap-seg" role="radiogroup" aria-label="Cobro">
                  {COLLECTION_OPTIONS.map((opt) => (
                    <label key={opt.value}>
                      <input
                        type="radio"
                        name="collection"
                        value={opt.value}
                        checked={collectionMethod === opt.value}
                        onChange={() => setCollectionMethod(opt.value)}
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
                <div className="ap-seg is-2" role="radiogroup" aria-label="Otros cobros" style={{ marginTop: 6 }}>
                  {COLLECTION_EXTRA.map((opt) => (
                    <label key={opt.value}>
                      <input
                        type="radio"
                        name="collection"
                        value={opt.value}
                        checked={collectionMethod === opt.value}
                        onChange={() => setCollectionMethod(opt.value)}
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {collectionMethod !== 'ninguno' ? (
                <Field
                  label="Monto cobrado"
                  hint="Opcional"
                  inputMode="decimal"
                  value={collectionAmount}
                  onChange={(e) => setCollectionAmount(e.target.value)}
                  placeholder="0.00"
                />
              ) : null}

              <label className="ap-check-row">
                <input
                  type="checkbox"
                  checked={partial}
                  onChange={(e) => setPartial(e.target.checked)}
                />
                <span>
                  <strong>Entrega parcial</strong>
                  <small>No llegó todo el pedido</small>
                </span>
              </label>
            </>
          ) : (
            <TextAreaField
              label="Motivo del rebote"
              value={bounceReason}
              onChange={(e) => setBounceReason(e.target.value)}
              required
              placeholder="Cliente cerrado, rechazó, dirección incorrecta…"
            />
          )}

          <TextAreaField
            label="Notas"
            hint="Opcional"
            value={podNotes}
            onChange={(e) => setPodNotes(e.target.value)}
            placeholder="Detalle útil para logística"
          />

          <div className="ap-field">
            <p className="ap-label">
              Fotos {mode === 'entrega' ? <span>*</span> : null}
            </p>
            <p className="ap-field-hint">
              {mode === 'entrega' ? 'Al menos una evidencia del local o del producto.' : 'Opcional'}
            </p>
            <div className="ap-photo-grid">
              <label className="ap-photo-add">
                <Icon name="camera" className="od-icon i-20" />
                <span>Agregar</span>
                <input
                  id="pod-photos"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  onChange={(e) => {
                    const files = Array.from(e.target.files || [])
                    setPhotos((prev) => [...prev, ...files].slice(0, 6))
                    if (files.length) setError(null)
                    e.currentTarget.value = ''
                  }}
                />
              </label>
              {previewUrls.map((url, index) => (
                <div key={url} className="ap-photo-thumb">
                  <img src={url} alt={`Vista previa ${index + 1}`} />
                  <button
                    type="button"
                    className="ap-photo-remove"
                    aria-label={`Quitar foto ${index + 1}`}
                    onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== index))}
                  >
                    <Icon name="x" className="od-icon i-14" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {!arrival.ok ? (
            <p className="ap-error is-visible" role="alert">
              {arrival.message || 'Saliste del radio del local. Vuelve para confirmar.'}
            </p>
          ) : null}

          <button
            type="submit"
            className="ap-btn ap-btn-primary ap-btn-block"
            disabled={saving || !arrival.ok}
          >
            {saving
              ? 'Guardando…'
              : mode === 'entrega'
                ? 'Confirmar entrega'
                : 'Confirmar rebote'}
          </button>
        </form>
      )}
    </section>
  )
}
