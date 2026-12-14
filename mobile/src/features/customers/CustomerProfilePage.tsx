import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ErrorState } from '../../components/feedback/Status.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import { PhotoField } from '../../components/ui/PhotoField.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useFormDraft } from '../../hooks/useFormDraft.ts'
import { usePresence } from '../../hooks/usePresence.ts'
import { PresenceCard } from '../../components/ui/PresenceCard.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { saveCustomerCard, uploadCustomerPhoto } from '../../services/establishment.ts'
import { getSupabase } from '../../services/supabase.ts'

export function CustomerProfilePage() {
  const { customerId } = useParams()
  const { profile } = useAuth()
  const { findCustomer, refresh } = usePortfolio()
  const customer = findCustomer(customerId)
  // Guardar la ficha cuenta como visita: debes estar a ≤ 25 m del local.
  const presence = usePresence(customer ?? null)
  const refreshGps = presence.refresh
  useEffect(() => {
    if (customer?.id) void refreshGps()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.id])
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [zone, setZone] = useState('')
  const [city, setCity] = useState('')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  // Se rellena una sola vez por local: un refresco de la cartera no debe pisar lo que se está editando.
  const prefilledFor = useRef<string | null>(null)
  const customerKey = customer?.id ?? null
  useEffect(() => {
    if (!customer || prefilledFor.current === customer.id) return
    prefilledFor.current = customer.id
    setName(customer.tradeName)
    setContact(customer.contact === '—' ? '' : customer.contact)
    setPhone(customer.phone)
    setAddress(customer.address)
    setZone(customer.zone === 'Sin zona' ? '' : customer.zone)
    setCity(customer.city)
  }, [customer])

  const draftSnapshot = useMemo(
    () => ({
      fields: { name, contact, phone, address, zone, city, notes },
      files: { photo: file },
    }),
    [name, contact, phone, address, zone, city, notes, file],
  )
  const draft = useFormDraft({
    draftKey: profile && customerKey ? `ficha:${profile.id}:${customerKey}` : null,
    snapshot: draftSnapshot,
    dirty: Boolean(
      file ||
        notes.trim() ||
        (customer &&
          (name !== customer.tradeName ||
            phone !== customer.phone ||
            address !== customer.address ||
            city !== customer.city)),
    ),
    onRestore: (saved) => {
      const f = saved.fields
      const text = (key: string, current: string) => (typeof f[key] === 'string' ? (f[key] as string) : current)
      setName((v) => text('name', v))
      setContact((v) => text('contact', v))
      setPhone((v) => text('phone', v))
      setAddress((v) => text('address', v))
      setZone((v) => text('zone', v))
      setCity((v) => text('city', v))
      setNotes((v) => text('notes', v))
      const photo = saved.files?.photo
      setFile(photo instanceof File ? photo : null)
    },
  })

  if (!customer) {
    return (
      <section className="ap-screen">
        <ErrorState
          title="Esa ficha no está"
          body="El cliente no está en tu cartera o el enlace no es válido."
          action={
            <Link className="ap-btn ap-btn-secondary" to="/clientes">
              Volver a clientes
            </Link>
          }
        />
      </section>
    )
  }

  const photo = customer.photoUrl

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const supabase = getSupabase()
    if (!supabase || !profile || !customer) return
    if (!file && !customer.photoUrl) {
      setError('Toma la foto del establecimiento para marcar la visita.')
      return
    }
    setSaving(true)
    setError(null)
    const check = await presence.verifyNow()
    if (!check.ok) {
      setError(check.message || 'Debes estar en el local para guardar la ficha y marcar la visita.')
      setSaving(false)
      return
    }
    try {
      const photoUrl = file ? await uploadCustomerPhoto(supabase, customer.id, file) : customer.photoUrl
      await saveCustomerCard(supabase, {
        sellerId: profile.id,
        customerId: customer.id,
        name,
        contact,
        phone,
        address,
        zone,
        city,
        photoUrl,
        notes,
        position: check.fix,
        presenceOverride: check.unverifiable,
      })
      await draft.clear()
      setSaved(true)
      setFile(null)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la ficha.')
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
              <p className="ap-eyebrow">Datos del local</p>
              <h1 className="ap-title ap-title-sm">{customer.tradeName}</h1>
            </div>
          </div>
        </div>
      </header>

      {customer.lat != null && customer.lng != null ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
          <Link
            className="ap-btn ap-btn-primary ap-btn-sm"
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
        </div>
      ) : (
        <p className="ap-sub" style={{ marginBottom: 12 }}>
          Este local no tiene GPS; no se puede abrir en el mapa.
        </p>
      )}

      {draft.restored ? (
        <div className="ap-offline" style={{ margin: '0 0 12px', justifyContent: 'space-between', gap: 8 }}>
          <span>Recuperamos lo que estabas editando.</span>
          <button
            type="button"
            className="ap-linkbtn"
            onClick={() => {
              void draft.discard()
              setName(customer.tradeName)
              setContact(customer.contact === '—' ? '' : customer.contact)
              setPhone(customer.phone)
              setAddress(customer.address)
              setZone(customer.zone === 'Sin zona' ? '' : customer.zone)
              setCity(customer.city)
              setNotes('')
              setFile(null)
            }}
          >
            Descartar
          </button>
        </div>
      ) : null}

      <form className="ap-stack-12" onSubmit={onSubmit}>
        {photo && !file ? (
          <img src={photo} alt="" style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 16 }} />
        ) : null}
        {!photo && !file ? (
          <p className="ap-sub">Esta ficha todavía no tiene foto del establecimiento.</p>
        ) : null}
        <PhotoField
          slotId={`ficha:${customer.id}:foto`}
          label={photo ? 'Cambiar foto del local' : 'Foto del local'}
          value={file}
          onChange={(next) => {
            setFile(next)
            setSaved(false)
          }}
        />
        <Field label="Nombre comercial" value={name} onChange={setName} />
        <Field label="Contacto" value={contact} onChange={setContact} />
        <Field label="Teléfono" value={phone} onChange={setPhone} inputMode="tel" />
        <Field label="Dirección" value={address} onChange={setAddress} />
        <Field label="Zona" value={zone} onChange={setZone} />
        <Field label="Ciudad" value={city} onChange={setCity} />
        <div className="ap-field">
          <label className="ap-label" htmlFor="local-notes">
            Nota de la visita
          </label>
          <textarea id="local-notes" className="ap-textarea" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
        <PresenceCard
          hasLocal
          hasPosition={presence.hasPosition}
          gpsLabel={presence.gpsLabel}
          ok={presence.ok}
          unverifiable={presence.unverifiable}
          distanceMeters={presence.distanceMeters}
          accuracy={presence.accuracy}
          message={presence.message}
          refreshing={presence.refreshing}
          onRefresh={() => void presence.refresh()}
          action="visita"
        />
        {customer.documentId ? <p className="ap-sub">Documento {customer.documentId}</p> : null}
        {error ? <p className="ap-error is-visible">{error}</p> : null}
        {saved ? <p className="ap-sub">Ficha guardada. La parada de hoy quedó como visitada.</p> : null}
        <button className="ap-btn ap-btn-primary ap-btn-block" type="submit" disabled={saving || !presence.ok}>
          {saving ? 'Guardando…' : 'Guardar ficha y foto'}
        </button>
        <Link className="ap-btn ap-btn-secondary ap-btn-block" to={`/pedidos/nuevo?cliente=${customer.id}`}>
          Registrar pedido
        </Link>
      </form>
    </section>
  )
}

function Field({
  label,
  value,
  onChange,
  inputMode,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  inputMode?: 'tel' | 'text'
}) {
  const id = label.toLowerCase().replace(/\s+/g, '-')
  return (
    <div className="ap-field">
      <label className="ap-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="ap-input" inputMode={inputMode} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}
