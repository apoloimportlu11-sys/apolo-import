import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../hooks/useAuth.tsx'
import { getSupabase } from '../../services/supabase.ts'

async function fileToJpeg(file: File) {
  const bitmap = await createImageBitmap(file)
  const max = 1200
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo preparar la foto.')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86))
  if (!blob) throw new Error('No se pudo preparar la foto.')
  return blob
}

export function StaffSetupPage() {
  const { profile, refreshProfile, signOut } = useAuth()
  const [phone, setPhone] = useState(profile?.phone || '')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!file) {
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!profile) return
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 6) {
      setError('Confirma un teléfono válido.')
      return
    }
    if (!file) {
      setError('Toma o elige la foto del carnet.')
      return
    }
    const supabase = getSupabase()
    if (!supabase) {
      setError('Falta la configuración de Supabase.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const blob = await fileToJpeg(file)
      const path = `${profile.id}/foto.jpg`
      const uploaded = await supabase.storage.from('staff-photos').upload(path, blob, {
        upsert: true,
        contentType: 'image/jpeg',
        cacheControl: '3600',
      })
      if (uploaded.error) {
        const detail = uploaded.error.message || ''
        throw new Error(
          /bucket|not found|schema/i.test(detail)
            ? 'Falta ejecutar logistica/sql/014_staff_photo.sql en Supabase.'
            : detail || 'No se pudo subir la foto.',
        )
      }
      const { data } = supabase.storage.from('staff-photos').getPublicUrl(path)
      const photoUrl = `${data.publicUrl}?v=${Date.now()}`
      const saved = await supabase.rpc('update_own_staff_profile', {
        p_phone: phone.trim(),
        p_photo_url: photoUrl,
      })
      if (saved.error) {
        const detail = saved.error.message || ''
        throw new Error(
          /update_own_staff_profile|schema cache|does not exist/i.test(detail)
            ? 'Falta ejecutar logistica/sql/014_staff_photo.sql en Supabase.'
            : detail,
        )
      }
      await refreshProfile()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo guardar la ficha.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="ap-app" style={{ padding: '24px 20px', overflowY: 'auto' }}>
      <form className="ap-stack-12" onSubmit={onSubmit} style={{ width: '100%', maxWidth: 420, marginInline: 'auto' }}>
        <div>
          <p className="ap-eyebrow">Ficha del repartidor</p>
          <h1 className="ap-title">Foto y teléfono</h1>
          <p className="ap-sub">
            El nombre y el DNI ya están en tu ficha. Confirma el celular y sube la foto para abrir la cartera y el carnet.
          </p>
        </div>

        <div className="ap-card ap-pad">
          <p className="ap-setting-title">{profile?.name}</p>
          <p className="ap-setting-sub" style={{ marginTop: 6 }}>
            DNI {profile?.documentId || '—'}
          </p>
          <p className="ap-setting-sub">Usuario {profile?.employeeCode || '—'}</p>
          {profile?.jobTitle ? <p className="ap-setting-sub">{profile.jobTitle}</p> : null}
        </div>

        <div className="ap-field">
          <label className="ap-label" htmlFor="staff-phone">
            Celular
          </label>
          <input
            id="staff-phone"
            className="ap-input"
            inputMode="tel"
            autoComplete="tel"
            required
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </div>

        <div className="ap-field">
          <span className="ap-label">Foto</span>
          {preview ? (
            <img
              src={preview}
              alt="Vista previa de la foto"
              style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', borderRadius: 16 }}
            />
          ) : (
            <p className="ap-sub">Todavía no hay foto. Se usa en el carnet y no se puede saltar.</p>
          )}
          <label className="ap-btn ap-btn-secondary ap-btn-block" style={{ marginTop: 8 }}>
            Tomar foto
            <input
              type="file"
              accept="image/*"
              capture="user"
              style={{ display: 'none' }}
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
          </label>
          <label className="ap-btn ap-btn-secondary ap-btn-block">
            Elegir de la galería
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
          </label>
        </div>

        {error ? (
          <p className="ap-error is-visible" role="alert">
            {error}
          </p>
        ) : null}

        <button className="ap-btn ap-btn-primary ap-btn-block" type="submit" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar y entrar'}
        </button>
        <button className="ap-btn ap-btn-secondary ap-btn-block" type="button" onClick={() => void signOut()}>
          Cerrar sesión
        </button>
      </form>
    </div>
  )
}
