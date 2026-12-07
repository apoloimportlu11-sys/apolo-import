import { useEffect, useState } from 'react'
import { renderStaffFace, renderStaffSeal, shareOrSavePng, type StaffBadgePerson } from '../../../../lib/logistics/staff-badge.ts'

export function StaffCardPanel({ person }: { person: StaffBadgePerson }) {
  const [busy, setBusy] = useState<'face' | 'seal' | 'both' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [faceUrl, setFaceUrl] = useState<string | null>(null)
  const [sealUrl, setSealUrl] = useState<string | null>(null)
  const slug = person.employeeCode || 'carnet'

  useEffect(() => {
    let cancelled = false
    let faceObject = ''
    let sealObject = ''
    void (async () => {
      try {
        const [face, seal] = await Promise.all([renderStaffFace(person), renderStaffSeal(person)])
        if (cancelled) return
        faceObject = URL.createObjectURL(face)
        sealObject = URL.createObjectURL(seal)
        setFaceUrl(faceObject)
        setSealUrl(sealObject)
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'No se pudo armar el carnet.')
      }
    })()
    return () => {
      cancelled = true
      if (faceObject) URL.revokeObjectURL(faceObject)
      if (sealObject) URL.revokeObjectURL(sealObject)
    }
  }, [person.name, person.jobTitle, person.employeeCode, person.hireDate, person.photoUrl])

  async function run(kind: 'face' | 'seal' | 'both') {
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'both') {
        const [face, seal] = await Promise.all([renderStaffFace(person), renderStaffSeal(person)])
        const files = [
          new File([face], `${slug}-cara.png`, { type: 'image/png' }),
          new File([seal], `${slug}-sello.png`, { type: 'image/png' }),
        ]
        if (navigator.canShare?.({ files })) {
          await navigator.share({ files, title: 'Carnet Apolo' })
        } else {
          await shareOrSavePng(face, files[0].name)
          await shareOrSavePng(seal, files[1].name)
        }
      } else {
        const blob = kind === 'face' ? await renderStaffFace(person) : await renderStaffSeal(person)
        await shareOrSavePng(blob, kind === 'face' ? `${slug}-cara.png` : `${slug}-sello.png`)
      }
    } catch (caught) {
      if (caught instanceof Error && caught.name === 'AbortError') return
      setError(caught instanceof Error ? caught.message : 'No se pudo guardar el carnet.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="ap-card ap-pad" style={{ marginTop: 16 }}>
      <p className="ap-sec-title" style={{ marginTop: 0 }}>
        Carnet
      </p>
      <p className="ap-sub">Cara y sello con Apolo, Overts y Valtrom. El DNI no sale en la imagen.</p>
      <div className="ap-stack-12" style={{ marginTop: 12 }}>
        {faceUrl ? <img src={faceUrl} alt="Cara del carnet" style={{ width: '100%', borderRadius: 16 }} /> : null}
        {sealUrl ? <img src={sealUrl} alt="Sello del carnet" style={{ width: '100%', borderRadius: 16 }} /> : null}
        {!faceUrl && !sealUrl && !error ? <p className="ap-sub">Armando el carnet…</p> : null}
        <button className="ap-btn ap-btn-primary ap-btn-block" type="button" disabled={busy !== null} onClick={() => void run('face')}>
          {busy === 'face' ? 'Armando…' : 'Guardar cara'}
        </button>
        <button className="ap-btn ap-btn-secondary ap-btn-block" type="button" disabled={busy !== null} onClick={() => void run('seal')}>
          {busy === 'seal' ? 'Armando…' : 'Guardar sello'}
        </button>
        <button className="ap-btn ap-btn-secondary ap-btn-block" type="button" disabled={busy !== null} onClick={() => void run('both')}>
          {busy === 'both' ? 'Armando…' : 'Compartir carnet'}
        </button>
      </div>
      {error ? (
        <p className="ap-error is-visible" role="alert" style={{ marginTop: 10 }}>
          {error}
        </p>
      ) : null}
    </div>
  )
}
