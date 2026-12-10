import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { Field, SelectField, TextAreaField } from '../../components/ui/Field.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { getSupabase } from '../../services/supabase.ts'
import {
  canCloseStopAtLocation,
  closeStopDelivery,
  DELIVERY_RADIUS_METERS,
  fetchStopDetail,
  listDeliveryEvidences,
  signedDeliveryEvidenceUrl,
  uploadDeliveryEvidence,
  type CollectionMethod,
  type DriverRouteStop,
  type DriverTodayRoute,
} from '../../services/delivery.ts'

type Mode = 'view' | 'entrega' | 'rebote'

const COLLECTION_OPTIONS: { value: CollectionMethod; label: string }[] = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'transferencia', label: 'Transferencia bancaria' },
  { value: 'iap', label: 'IAP' },
  { value: 'ninguno', label: 'Sin cobro' },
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
        <p className="ap-empty-text">Cargando parada…</p>
      </section>
    )
  }

  if (!stop) {
    return (
      <section className="ap-screen">
        <header className="ap-head">
          <Link to="/" className="ap-iconbtn" aria-label="Volver">
            <Icon name="chevronLeft" className="od-icon i-20" />
          </Link>
          <h1 className="ap-title">Parada</h1>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Link to="/" className="ap-iconbtn" aria-label="Volver">
              <Icon name="chevronLeft" className="od-icon i-20" />
            </Link>
            <div>
              <p className="ap-eyebrow">
                Stop {String(stop.sequence).padStart(2, '0')}
                {route ? ` · ${route.code}` : ''}
              </p>
              <h1 className="ap-title" style={{ fontSize: 22 }}>
                {stop.clientName}
              </h1>
              <p className="ap-sub">
                {stop.orderCode || 'Pedido'}
                {stop.city ? ` · Zona/ciudad: ${stop.city}` : ''}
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

      <div className="ap-panel" style={{ padding: 14, marginBottom: 14 }}>
        {stop.address ? <p className="ap-sub" style={{ margin: '0 0 6px' }}>{stop.address}</p> : null}
        {stop.phone ? <p className="ap-sub" style={{ margin: 0 }}>Tel: {stop.phone}</p> : null}
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {stop.lat != null && stop.lng != null ? (
            <>
              <Link
                className="ap-btn ap-btn-primary ap-btn-sm"
                to={`/mapa/navegar?lat=${stop.lat}&lng=${stop.lng}&label=${encodeURIComponent(stop.clientName)}`}
              >
                Navegar aquí
              </Link>
              <Link className="ap-btn ap-btn-secondary ap-btn-sm" to="/mapa">
                Ver en mapa
              </Link>
            </>
          ) : (
            <p className="ap-sub" style={{ margin: 0 }}>
              Sin GPS del local: no se puede registrar hasta que logística lo geocodifique.
            </p>
          )}
        </div>
      </div>

      <div className="ap-panel" style={{ padding: 14, marginBottom: 14 }}>
        <p className="ap-eyebrow" style={{ marginTop: 0 }}>
          Productos
        </p>
        {stop.lines.length === 0 ? (
          <p className="ap-sub">Sin líneas visibles (revisa permisos SQL 021).</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {stop.lines.map((line) => (
              <li
                key={line.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '8px 0',
                  borderBottom: '1px solid var(--ap-line, #e5e7eb)',
                }}
              >
                <span>
                  {line.productName}
                  {line.unit ? ` · ${line.unit}` : ''}
                </span>
                <strong>×{line.quantity}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(existingUrls.length > 0 || previewUrls.length > 0) && mode === 'view' ? (
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 14 }}>
          {existingUrls.map((url) => (
            <img
              key={url}
              src={url}
              alt="Evidencia"
              style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 8 }}
            />
          ))}
        </div>
      ) : null}

      {open ? (
        <div
          className="ap-panel"
          style={{
            padding: 14,
            marginBottom: 14,
            borderColor: arrival.ok ? undefined : 'var(--ap-warn, #ca8a04)',
          }}
        >
          <p className="ap-eyebrow" style={{ marginTop: 0 }}>
            Presencia en el local
          </p>
          <p className="ap-sub" style={{ margin: '0 0 6px' }}>
            {gpsLabel}
            {arrival.meters != null ? ` · ~${arrival.meters} m` : ''}
            {` · radio ${DELIVERY_RADIUS_METERS} m`}
          </p>
          {arrival.ok ? (
            <p className="ap-sub" style={{ margin: 0, color: 'var(--ap-ok, #15803d)' }}>
              Dentro del radio. Ya puedes registrar entrega o rebote.
            </p>
          ) : (
            <p className="ap-sub" style={{ margin: 0 }}>
              {arrival.message ||
                (gpsStatus !== 'on'
                  ? 'Esperando GPS…'
                  : 'Acércate al establecimiento para habilitar el formulario.')}
            </p>
          )}
        </div>
      ) : null}

      {!open ? (
        <div className="ap-panel" style={{ padding: 14 }}>
          <p className="ap-sub" style={{ marginTop: 0 }}>
            Estado: <strong>{stop.status}</strong>
          </p>
          {stop.receivedByName ? (
            <p className="ap-sub">Recibió: {stop.receivedByName}</p>
          ) : null}
          {stop.collectionMethod ? (
            <p className="ap-sub">Cobro: {stop.collectionMethod}</p>
          ) : null}
          {stop.bounceReason ? <p className="ap-sub">Rebote: {stop.bounceReason}</p> : null}
        </div>
      ) : mode === 'view' ? (
        <div style={{ display: 'grid', gap: 10 }}>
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
          {!arrival.ok ? (
            <p className="ap-sub" style={{ margin: 0, textAlign: 'center' }}>
              El formulario se habilita al llegar al local.
            </p>
          ) : null}
        </div>
      ) : (
        <form className="ap-stack-12" onSubmit={(e) => void onSubmit(e)}>
          <button
            type="button"
            className="ap-btn ap-btn-secondary ap-btn-sm"
            onClick={() => {
              setMode('view')
              setPhotos([])
              setError(null)
            }}
          >
            Cancelar
          </button>

          {mode === 'entrega' ? (
            <>
              <Field
                label="¿A quién se entregó?"
                value={receivedByName}
                onChange={(e) => setReceivedByName(e.target.value)}
                required
                placeholder="Nombre del receptor"
              />
              <Field
                label="DNI / documento (opcional)"
                value={receivedByDoc}
                onChange={(e) => setReceivedByDoc(e.target.value)}
              />
              <SelectField
                label="Relación"
                value={receivedByRelation}
                onChange={(e) => setReceivedByRelation(e.target.value)}
              >
                <option value="dueño">Dueño</option>
                <option value="encargado">Encargado</option>
                <option value="otro">Otro</option>
              </SelectField>
              <SelectField
                label="Método de cobro"
                value={collectionMethod}
                onChange={(e) => setCollectionMethod(e.target.value as CollectionMethod)}
              >
                {COLLECTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </SelectField>
              {collectionMethod !== 'ninguno' ? (
                <Field
                  label="Monto cobrado (opcional)"
                  inputMode="decimal"
                  value={collectionAmount}
                  onChange={(e) => setCollectionAmount(e.target.value)}
                  placeholder="0.00"
                />
              ) : null}
              <label className="ap-setting" style={{ padding: '8px 0' }}>
                <input
                  type="checkbox"
                  checked={partial}
                  onChange={(e) => setPartial(e.target.checked)}
                />
                <span className="ap-setting-main">
                  <span className="ap-setting-title">Entrega parcial</span>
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
            label="Notas (opcional)"
            value={podNotes}
            onChange={(e) => setPodNotes(e.target.value)}
          />

          <div>
            <label className="ap-label" htmlFor="pod-photos">
              Fotos {mode === 'entrega' ? '(obligatorio)' : '(opcional)'}
            </label>
            <input
              id="pod-photos"
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files || [])
                setPhotos((prev) => [...prev, ...files].slice(0, 6))
              }}
            />
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginTop: 8 }}>
              {previewUrls.map((url) => (
                <img
                  key={url}
                  src={url}
                  alt="Vista previa"
                  style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }}
                />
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
