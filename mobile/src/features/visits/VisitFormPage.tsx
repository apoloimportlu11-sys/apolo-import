import { useMemo, useState, type FormEvent } from 'react'
import { PhotoField, PhotoGalleryField } from '../../components/ui/PhotoField.tsx'
import { useFormDraft } from '../../hooks/useFormDraft.ts'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../../components/feedback/Status.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { visitOutcomeCode } from '../../services/establishment.ts'
import {
  PRESENCE_RADIUS_METERS,
  distanceToLocalMeters,
  withSinVerificacionNote,
} from '../../services/geo.ts'
import {
  enqueuePendingVisit,
  fileToPendingEvidence,
  flushPendingVisits,
  isProbablyOffline,
} from '../../services/offlineQueue.ts'
import { getSupabase } from '../../services/supabase.ts'
import {
  checkoutFieldVisit,
  createFieldVisit,
  isRetryableSyncError,
  uploadFieldVisitEvidence,
} from '../../services/visits.ts'

const OUTCOMES = [
  { label: 'Realizada', hint: 'Visita completada en el local' },
  { label: 'Con interés', hint: 'Hubo interés comercial' },
  { label: 'Pedido generado', hint: 'Se generó o confirmó pedido' },
  { label: 'No encontrado', hint: 'Cerrado, ausente o no ubicado' },
  { label: 'Programada', hint: 'Quedó reagendada' },
  { label: 'Cancelada', hint: 'No se realizó la visita' },
] as const

export function VisitFormPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const gps = useGps()
  const { findCustomer, customers } = usePortfolio()
  const preselectedId = params.get('cliente') || ''
  const locked = Boolean(preselectedId)

  const preselected = findCustomer(preselectedId || undefined)
  const [customerId, setCustomerId] = useState(preselected?.id ?? '')
  const [outcome, setOutcome] = useState('Realizada')
  const [note, setNote] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [selfie, setSelfie] = useState<File | null>(null)
  const [forceUnverified, setForceUnverified] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  // Borrador: no se pierde si Android recarga la app (cámara, cambio de app, cierre).
  const draftSnapshot = useMemo(
    () => ({
      fields: { customerId, outcome, note, forceUnverified },
      files: { selfie, photos: files },
    }),
    [customerId, outcome, note, forceUnverified, selfie, files],
  )
  const draft = useFormDraft({
    draftKey: profile ? `visita:${profile.id}:${preselectedId || 'libre'}` : null,
    snapshot: draftSnapshot,
    dirty: Boolean(note.trim() || selfie || files.length || (!locked && customerId)),
    onRestore: (saved) => {
      const f = saved.fields
      if (!locked && typeof f.customerId === 'string') setCustomerId(f.customerId)
      if (typeof f.outcome === 'string') setOutcome(f.outcome)
      if (typeof f.note === 'string') setNote(f.note)
      setForceUnverified(f.forceUnverified === true)
      const savedSelfie = saved.files?.selfie
      const savedPhotos = saved.files?.photos
      setSelfie(savedSelfie instanceof File ? savedSelfie : null)
      setFiles(Array.isArray(savedPhotos) ? savedPhotos.slice(0, 5) : [])
    },
  })

  const customer = useMemo(
    () => findCustomer(customerId) || (locked ? preselected : undefined),
    [customerId, findCustomer, locked, preselected],
  )

  const distanceMeters = useMemo(
    () => distanceToLocalMeters(gps.position, customer ?? null),
    [gps.position, customer],
  )

  const inRadius =
    distanceMeters != null && distanceMeters <= PRESENCE_RADIUS_METERS
  const canVerifyPresence = Boolean(customer?.lat != null && customer?.lng != null && gps.position)
  const needsOverride = !inRadius
  const presenceBlocked = needsOverride && !forceUnverified

  if (customers.length === 0) {
    return (
      <section className="ap-screen">
        <EmptyState
          title="Sin cartera"
          body="No hay establecimientos asignados para registrar visita."
          action={
            <Link className="ap-btn ap-btn-secondary" to="/clientes">
              Ir a clientes
            </Link>
          }
        />
      </section>
    )
  }

  if (locked && !preselected) {
    return (
      <section className="ap-screen">
        <EmptyState
          title="Local no encontrado"
          body="Ese establecimiento no está en tu cartera o ya no está asignado."
          action={
            <Link className="ap-btn ap-btn-secondary" to="/visitas">
              Volver a visitas
            </Link>
          }
        />
      </section>
    )
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const supabase = getSupabase()
    const targetId = locked ? preselectedId : customerId
    if (!targetId || !supabase || !profile) return

    const chosen = findCustomer(targetId)
    const code = visitOutcomeCode(outcome)
    const closes = code === 'realizada' || code === 'interes' || code === 'pedido'
    const override = needsOverride && forceUnverified

    if (presenceBlocked) {
      setError(
        distanceMeters == null
          ? 'Activa el GPS o acércate al local. Si no puedes verificar, marca «Registrar sin verificación».'
          : `Estás a ~${distanceMeters} m (máx. ${PRESENCE_RADIUS_METERS} m). Acércate o marca «Registrar sin verificación».`,
      )
      return
    }

    if (!selfie) {
      setError('La selfie de check-in es obligatoria (tu cara en el local).')
      return
    }

    if (closes && files.length === 0 && !chosen?.photoUrl) {
      setError('Para cerrar la visita agrega al menos una foto del local.')
      return
    }

    setSaving(true)
    setError(null)
    const notes = withSinVerificacionNote(note.trim(), override)
    const photoFiles = files.slice(0, 5)
    const allPending = async () => {
      const evidences = [
        await fileToPendingEvidence(selfie!, 'selfie'),
        ...(await Promise.all(photoFiles.map((f) => fileToPendingEvidence(f, 'evidencia')))),
      ]
      return evidences
    }

    try {
      if (isProbablyOffline()) {
        await enqueuePendingVisit({
          sellerId: profile.id,
          customerId: targetId,
          outcome: code,
          notes,
          markVisited: closes && !override,
          closes: closes && !override,
          presenceOverride: override,
          evidences: await allPending(),
        })
        setSaved(true)
        await draft.clear()
        navigate('/visitas', { replace: true })
        return
      }

      const created = await createFieldVisit(supabase, {
        sellerId: profile.id,
        customerId: targetId,
        outcome: code,
        notes,
        markVisited: closes && !override,
        presenceOverride: override,
      })

      if (closes && !override) {
        try {
          await checkoutFieldVisit(supabase, created.id)
        } catch {
          /* checkout opcional */
        }
      }

      const uploadAll = async () => {
        await uploadFieldVisitEvidence(supabase, {
          visitId: created.id,
          userId: profile.id,
          file: selfie!,
          kind: 'selfie',
        })
        for (const file of photoFiles) {
          await uploadFieldVisitEvidence(supabase, {
            visitId: created.id,
            userId: profile.id,
            file,
            kind: 'evidencia',
          })
        }
      }

      try {
        await uploadAll()
      } catch (err) {
        if (isRetryableSyncError(err)) {
          await enqueuePendingVisit({
            sellerId: profile.id,
            customerId: targetId,
            outcome: code,
            notes,
            markVisited: false,
            closes: false,
            presenceOverride: override,
            evidences: await allPending(),
            existingVisitId: created.id,
          })
          setError('Visita guardada. Las fotos quedaron en cola para reintentar.')
          setSaved(true)
          await draft.clear()
          navigate('/visitas', { replace: true })
          return
        }
        throw err
      }

      void flushPendingVisits(supabase).catch(() => undefined)
      setSaved(true)
      await draft.clear()
      navigate('/visitas', { replace: true })
    } catch (err) {
      try {
        await enqueuePendingVisit({
          sellerId: profile.id,
          customerId: targetId,
          outcome: code,
          notes,
          markVisited: closes && !override,
          closes: closes && !override,
          presenceOverride: override,
          evidences: await allPending(),
        })
        setSaved(true)
        await draft.clear()
        navigate('/visitas', { replace: true })
      } catch {
        setError(err instanceof Error ? err.message : 'No se pudo guardar la visita.')
      }
    } finally {
      setSaving(false)
    }
  }

  const hasGps = customer?.lat != null && customer?.lng != null

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div className="ap-head-left">
            <Link className="ap-iconbtn" to="/visitas" aria-label="Volver">
              <Icon name="chevronLeft" className="od-icon i-20" />
            </Link>
            <div>
              <p className="ap-eyebrow">
                {locked ? 'Establecimiento de la ruta' : 'Visita de cartera'}
              </p>
              <h1 className="ap-title ap-title-sm">Registrar visita</h1>
            </div>
          </div>
        </div>
      </header>

      {draft.restored ? (
        <div className="ap-offline" style={{ margin: '0 0 12px', justifyContent: 'space-between', gap: 8 }}>
          <span>Recuperamos lo que estabas registrando.</span>
          <button
            type="button"
            className="ap-linkbtn"
            onClick={() => {
              void draft.discard()
              setOutcome('Realizada')
              setNote('')
              setFiles([])
              setSelfie(null)
              setForceUnverified(false)
              if (!locked) setCustomerId('')
            }}
          >
            Descartar
          </button>
        </div>
      ) : null}

      <form onSubmit={onSubmit}>
        <div className="ap-card ap-pad" style={{ marginBottom: 14 }}>
          <p className="ap-eyebrow">Establecimiento</p>
          {locked && customer ? (
            <>
              <p className="ap-list-title" style={{ marginTop: 4 }}>
                {customer.tradeName}
              </p>
              <p className="ap-list-sub" style={{ marginTop: 4 }}>
                {[customer.address, customer.zone || customer.city].filter(Boolean).join(' · ') ||
                  'Sin dirección'}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                {hasGps ? (
                  <>
                    <Link
                      className="ap-btn ap-btn-secondary ap-btn-sm"
                      to={`/mapa?cliente=${encodeURIComponent(customer.id)}`}
                    >
                      Ver en mapa
                    </Link>
                    <Link
                      className="ap-btn ap-btn-secondary ap-btn-sm"
                      to={`/mapa/navegar?cliente=${encodeURIComponent(customer.id)}`}
                    >
                      Navegar
                    </Link>
                  </>
                ) : null}
                <Link className="ap-btn ap-btn-secondary ap-btn-sm" to={`/clientes/${customer.id}`}>
                  Editar ficha
                </Link>
              </div>
            </>
          ) : (
            <div className="ap-field" style={{ marginBottom: 0, marginTop: 8 }}>
              <label className="ap-label" htmlFor="visit-client">
                Local de tu cartera <span>*</span>
              </label>
              <select
                id="visit-client"
                className="ap-select"
                value={customerId}
                onChange={(event) => {
                  setCustomerId(event.target.value)
                  setForceUnverified(false)
                  setSaved(false)
                }}
                required
              >
                <option value="">Elegir establecimiento…</option>
                {customers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.tradeName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="ap-card ap-pad" style={{ marginBottom: 14 }}>
          <p className="ap-eyebrow">Presencia GPS</p>
          <p className="ap-list-sub" style={{ marginTop: 6 }}>
            {!gps.position
              ? gps.label || 'Obteniendo GPS…'
              : distanceMeters == null
                ? 'Local sin GPS o sin posición — no se puede verificar radio.'
                : inRadius
                  ? `En radio · ~${distanceMeters} m (máx. ${PRESENCE_RADIUS_METERS} m)`
                  : `Fuera de radio · ~${distanceMeters} m (máx. ${PRESENCE_RADIUS_METERS} m)`}
          </p>
          {needsOverride ? (
            <label
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'flex-start',
                marginTop: 12,
                fontSize: 14,
              }}
            >
              <input
                type="checkbox"
                checked={forceUnverified}
                onChange={(e) => {
                  setForceUnverified(e.target.checked)
                  setSaved(false)
                }}
                style={{ marginTop: 3 }}
              />
              <span>
                <strong>Registrar sin verificación</strong>
                <span className="ap-list-sub" style={{ display: 'block', marginTop: 2 }}>
                  Quedará marcada para revisión del administrador (no cuenta como visita en radio).
                </span>
              </span>
            </label>
          ) : canVerifyPresence ? (
            <p className="ap-list-sub" style={{ marginTop: 8, color: '#059669' }}>
              Listo para registrar con GPS verificado.
            </p>
          ) : null}
        </div>

        <fieldset className="ap-field" style={{ border: 0, padding: 0 }}>
          <legend className="ap-label" style={{ marginBottom: 8 }}>
            Resultado <span>*</span>
          </legend>
          <div style={{ display: 'grid', gap: 8 }}>
            {OUTCOMES.map((item) => {
              const active = outcome === item.label
              return (
                <button
                  key={item.label}
                  type="button"
                  className={`ap-btn ${active ? 'ap-btn-primary' : 'ap-btn-secondary'}`}
                  style={{
                    justifyContent: 'flex-start',
                    textAlign: 'left',
                    height: 'auto',
                    padding: '12px 14px',
                  }}
                  onClick={() => {
                    setOutcome(item.label)
                    setSaved(false)
                  }}
                  aria-pressed={active}
                >
                  <span>
                    <strong style={{ display: 'block' }}>{item.label}</strong>
                    <span className="ap-list-sub" style={{ display: 'block', marginTop: 2 }}>
                      {item.hint}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>

        <PhotoField
          slotId="visita:selfie"
          label="Selfie de check-in *"
          hint="Obligatoria. Foto tuya en el establecimiento (cámara frontal)."
          facing="user"
          value={selfie}
          onChange={(file) => {
            setSelfie(file)
            setSaved(false)
          }}
        />

        <div className="ap-field">
          <label className="ap-label" htmlFor="visit-note">
            Notas
          </label>
          <textarea
            id="visit-note"
            className="ap-textarea"
            value={note}
            onChange={(event) => {
              setNote(event.target.value)
              setSaved(false)
            }}
            placeholder="Ej. Hablé con el dueño, pidió catálogo…"
          />
        </div>

        <PhotoGalleryField
          slotId="visita:fotos"
          label="Fotos del local"
          hint="Recomendado: fachada / interior (meta ≥ 3 en total con selfie)."
          limit={5}
          value={files}
          onChange={(next) => {
            setFiles(next)
            setSaved(false)
          }}
        />

        {error ? <p className="ap-error is-visible">{error}</p> : null}

        {saved ? (
          <div className="ap-offline" style={{ margin: '12px 0' }}>
            <Icon name="check" className="od-icon i-16" />
            <span>Visita guardada · {outcome}.</span>
          </div>
        ) : null}

        <button
          className="ap-btn ap-btn-primary ap-btn-block"
          type="submit"
          style={{ marginTop: 8 }}
          disabled={(!locked && !customerId) || saving || presenceBlocked || !selfie}
        >
          {saving
            ? 'Guardando…'
            : forceUnverified
              ? 'Guardar sin verificación'
              : 'Guardar visita'}
        </button>
      </form>
    </section>
  )
}
