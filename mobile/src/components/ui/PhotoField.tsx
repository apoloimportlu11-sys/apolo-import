import { useEffect, useMemo, useRef, useState } from 'react'
import { pickPhotos, subscribeRestoredPhotos, type PhotoSource } from '../../services/photos.ts'

function useObjectUrls(files: File[]) {
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const created = files.map((file) => URL.createObjectURL(file))
    setUrls(created)
    return () => created.forEach((url) => URL.revokeObjectURL(url))
  }, [files])
  return urls
}

function PickButtons({
  busy,
  canAdd = true,
  hasValue,
  onPick,
}: {
  busy: boolean
  canAdd?: boolean
  hasValue: boolean
  onPick: (source: PhotoSource) => void
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
      <button
        type="button"
        className="ap-btn ap-btn-secondary"
        disabled={busy || !canAdd}
        onClick={() => onPick('camera')}
      >
        {busy ? 'Abriendo…' : hasValue ? 'Otra foto' : 'Cámara'}
      </button>
      <button
        type="button"
        className="ap-btn ap-btn-secondary"
        disabled={busy || !canAdd}
        onClick={() => onPick('gallery')}
      >
        Galería
      </button>
    </div>
  )
}

type CommonProps = {
  /** Id estable del campo (para recuperar la foto si Android recarga la app). */
  slotId: string
  label: string
  hint?: string
  /** 'user' = cámara frontal (selfie). */
  facing?: 'user' | 'environment'
}

/** Una sola foto: cámara o galería. */
export function PhotoField({
  slotId,
  label,
  hint,
  facing,
  value,
  onChange,
}: CommonProps & { value: File | null; onChange: (file: File | null) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const files = useMemo(() => (value ? [value] : []), [value])
  const [preview] = useObjectUrls(files)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(
    () =>
      subscribeRestoredPhotos(slotId, (file) => {
        onChangeRef.current(file)
      }),
    [slotId],
  )

  async function pick(source: PhotoSource) {
    setError(null)
    setBusy(true)
    try {
      const [file] = await pickPhotos({ source, facing, slotId })
      if (file) onChange(file)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo obtener la foto.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ap-field">
      <span className="ap-label">{label}</span>
      {hint ? (
        <p className="ap-sub" style={{ margin: 0 }}>
          {hint}
        </p>
      ) : null}
      {preview ? (
        <img
          src={preview}
          alt=""
          style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 16, marginTop: 8 }}
        />
      ) : null}
      <PickButtons busy={busy} hasValue={Boolean(value)} onPick={pick} />
      {value ? (
        <button
          type="button"
          className="ap-linkbtn"
          style={{ marginTop: 6 }}
          onClick={() => onChange(null)}
        >
          Quitar foto
        </button>
      ) : null}
      {error ? <p className="ap-error is-visible">{error}</p> : null}
    </div>
  )
}

/** Varias fotos (hasta `limit`): cámara o galería. */
export function PhotoGalleryField({
  slotId,
  label,
  hint,
  facing,
  limit = 5,
  value,
  onChange,
}: CommonProps & { limit?: number; value: File[]; onChange: (files: File[]) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const previews = useObjectUrls(value)
  const valueRef = useRef(value)
  valueRef.current = value
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(
    () =>
      subscribeRestoredPhotos(slotId, (file) => {
        onChangeRef.current([...valueRef.current, file].slice(0, limit))
      }),
    [slotId, limit],
  )

  async function pick(source: PhotoSource) {
    setError(null)
    setBusy(true)
    try {
      const room = limit - valueRef.current.length
      if (room <= 0) return
      const picked = await pickPhotos({
        source,
        facing,
        slotId,
        multiple: true,
        limit: room,
      })
      if (picked.length) onChange([...valueRef.current, ...picked].slice(0, limit))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo obtener la foto.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ap-field">
      <span className="ap-label">{label}</span>
      {hint ? (
        <p className="ap-sub" style={{ margin: 0 }}>
          {hint}
        </p>
      ) : null}
      {previews.length ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 8 }}>
          {previews.map((src, index) => (
            <div key={src} style={{ position: 'relative' }}>
              <img
                src={src}
                alt=""
                style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 12 }}
              />
              <button
                type="button"
                aria-label="Quitar foto"
                className="ap-iconbtn"
                style={{ position: 'absolute', top: 4, right: 4, width: 28, height: 28 }}
                onClick={() => onChange(value.filter((_, i) => i !== index))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}
      <PickButtons
        busy={busy}
        canAdd={value.length < limit}
        hasValue={value.length > 0}
        onPick={pick}
      />
      <p className="ap-list-sub" style={{ marginTop: 6 }}>
        {value.length} de {limit} fotos
      </p>
      {error ? <p className="ap-error is-visible">{error}</p> : null}
    </div>
  )
}
