import { useCallback, useEffect, useRef, useState } from 'react'
import { clearDraft, loadDraft, saveDraft, type DraftSnapshot } from '../services/drafts.ts'

type Options = {
  /** null = sin borrador (p. ej. todavía no hay usuario). */
  draftKey: string | null
  /** Estado actual del formulario. */
  snapshot: DraftSnapshot
  /** true cuando el usuario ya escribió o eligió algo que valga la pena guardar. */
  dirty: boolean
  /** Se llama una vez con el borrador guardado para rellenar el formulario. */
  onRestore: (draft: DraftSnapshot) => void
}

/**
 * Persiste el formulario en IndexedDB para no perder datos si Android recarga
 * o cierra la app (cámara, cambio de app, memoria baja).
 */
export function useFormDraft({ draftKey, snapshot, dirty, onRestore }: Options) {
  const [ready, setReady] = useState(false)
  const [restored, setRestored] = useState(false)
  const latest = useRef({ snapshot, dirty })
  const disabled = useRef(false)
  const onRestoreRef = useRef(onRestore)
  latest.current = { snapshot, dirty }
  onRestoreRef.current = onRestore

  // Restaurar al montar.
  useEffect(() => {
    disabled.current = false
    setReady(false)
    setRestored(false)
    if (!draftKey) return
    let cancelled = false
    void loadDraft(draftKey).then((draft) => {
      if (cancelled) return
      if (draft) {
        onRestoreRef.current(draft)
        setRestored(true)
      }
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [draftKey])

  const persist = useCallback(() => {
    if (!draftKey || disabled.current) return Promise.resolve()
    const { snapshot: current, dirty: isDirty } = latest.current
    return (isDirty ? saveDraft(draftKey, current) : clearDraft(draftKey)).catch(() => undefined)
  }, [draftKey])

  // Guardado con debounce en cada cambio.
  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(() => void persist(), 350)
    return () => window.clearTimeout(timer)
  }, [ready, snapshot, dirty, persist])

  // Guardado inmediato al salir de la app.
  useEffect(() => {
    if (!ready) return
    const flush = () => void persist()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
      flush() // al salir de la pantalla también se conserva lo último escrito
    }
  }, [ready, persist])

  /** Borra el borrador (registro exitoso). Evita que se vuelva a guardar. */
  const clear = useCallback(async () => {
    disabled.current = true
    if (draftKey) await clearDraft(draftKey)
  }, [draftKey])

  /** Descarta el borrador restaurado; el formulario debe reiniciarse en el llamador. */
  const discard = useCallback(async () => {
    if (draftKey) await clearDraft(draftKey)
    setRestored(false)
  }, [draftKey])

  return { ready, restored, clear, discard, dismissRestored: () => setRestored(false) }
}
