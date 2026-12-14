import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useFormDraft } from '../../hooks/useFormDraft.ts'
import { usePresence } from '../../hooks/usePresence.ts'
import { PresenceCard } from '../../components/ui/PresenceCard.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import {
  createSellerOrder,
  fetchCatalog,
  type CatalogProduct,
  type SellerOrderLineInput,
} from '../../services/orders.ts'
import { getSupabase } from '../../services/supabase.ts'

type CartLine = SellerOrderLineInput & { key: string }

export function OrderFormPage() {
  const { profile } = useAuth()
  const { customers, findCustomer } = usePortfolio()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const preset = findCustomer(params.get('cliente') ?? undefined)
  const [customerId, setCustomerId] = useState(preset?.id || '')
  const [catalog, setCatalog] = useState<CatalogProduct[]>([])
  const [catalogQuery, setCatalogQuery] = useState('')
  const [productId, setProductId] = useState('')
  const [presentationId, setPresentationId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [cart, setCart] = useState<CartLine[]>([])
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (preset?.id) setCustomerId(preset.id)
  }, [preset?.id])

  // Borrador: el pedido en curso sobrevive a volver a la app o a que Android la recargue.
  const draftSnapshot = useMemo(
    () => ({
      fields: { customerId, productId, presentationId, quantity, cart, notes },
    }),
    [customerId, productId, presentationId, quantity, cart, notes],
  )
  const draft = useFormDraft({
    draftKey: profile ? `pedido:${profile.id}:${params.get('cliente') || 'libre'}` : null,
    snapshot: draftSnapshot,
    dirty: Boolean(cart.length || notes.trim()),
    onRestore: (saved) => {
      const f = saved.fields
      if (!preset?.id && typeof f.customerId === 'string') setCustomerId(f.customerId)
      if (typeof f.productId === 'string') setProductId(f.productId)
      if (typeof f.presentationId === 'string') setPresentationId(f.presentationId)
      if (typeof f.quantity === 'number') setQuantity(f.quantity)
      if (Array.isArray(f.cart)) setCart(f.cart as CartLine[])
      if (typeof f.notes === 'string') setNotes(f.notes)
    },
  })
  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) return
    void fetchCatalog(supabase)
      .then(setCatalog)
      .catch((err) => setError(err instanceof Error ? err.message : 'No se pudo leer el catálogo.'))
  }, [])

  const filteredCatalog = useMemo(() => {
    const needle = catalogQuery.trim().toLowerCase()
    if (!needle) return catalog
    return catalog.filter((item) =>
      [item.brand, item.name].join(' ').toLowerCase().includes(needle),
    )
  }, [catalog, catalogQuery])

  const product = useMemo(() => catalog.find((item) => item.id === productId), [catalog, productId])
  const customer = findCustomer(customerId)

  // Presencia: el vendedor debe estar a ≤ 25 m del local para registrar el pedido.
  const presence = usePresence(customer ?? null)
  const presenceBlocked = Boolean(customer) && !presence.ok
  const refreshGps = presence.refresh
  const customerKey = customer?.id ?? ''
  useEffect(() => {
    if (customerKey) void refreshGps()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerKey])
  const needsPresentation = Boolean(product?.presentations.length)
  const cartUnits = cart.reduce((sum, line) => sum + line.quantity, 0)

  function addToCart() {
    if (!product) {
      setError('Elige un producto.')
      return
    }
    if (needsPresentation && !presentationId) {
      setError('Elige la presentación.')
      return
    }
    const presentation = product.presentations.find((item) => item.id === presentationId)
    const qty = Math.max(1, Math.floor(quantity) || 1)
    const key = `${product.id}:${presentation?.id || ''}`
    setCart((prev) => {
      const existing = prev.find((line) => line.key === key)
      if (existing) {
        return prev.map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + qty } : line,
        )
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          productName: product.name,
          brand: product.brand,
          presentationId: presentation?.id || '',
          presentationLabel: presentation?.label || '',
          quantity: qty,
        },
      ]
    })
    setQuantity(1)
    setError(null)
  }

  function removeFromCart(key: string) {
    setCart((prev) => prev.filter((line) => line.key !== key))
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const supabase = getSupabase()
    if (!supabase || !profile || !customer) return
    if (!cart.length) {
      setError('Agrega uno o más productos al pedido.')
      return
    }
    setSaving(true)
    setError(null)
    // Lectura fresca del GPS justo antes de guardar: debes estar a ≤ 25 m del local.
    const check = await presence.verifyNow()
    if (!check.ok) {
      setError(check.message || 'Debes estar en el local para registrar el pedido.')
      setSaving(false)
      return
    }
    try {
      const created = await createSellerOrder(supabase, {
        sellerId: profile.id,
        customerId: customer.id,
        clientName: customer.tradeName,
        phone: customer.phone,
        city: customer.city,
        notes,
        lines: cart.map(({ key: _key, ...line }) => line),
      })
      await draft.clear()
      navigate('/pedidos', { state: { justCreated: created.code } })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el pedido.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div className="ap-head-left">
            <Link className="ap-iconbtn" to="/pedidos" aria-label="Volver">
              <Icon name="chevronLeft" className="od-icon i-20" />
            </Link>
            <div>
              <p className="ap-eyebrow">Venta de campo</p>
              <h1 className="ap-title ap-title-sm">Registrar pedido</h1>
            </div>
          </div>
        </div>
        <p className="ap-sub">
          Puedes agregar varios productos. Logística los ve para alistar.
        </p>
      </header>

      {draft.restored ? (
        <div className="ap-offline" style={{ margin: '0 0 12px', justifyContent: 'space-between', gap: 8 }}>
          <span>Recuperamos el pedido que estabas armando.</span>
          <button
            type="button"
            className="ap-linkbtn"
            onClick={() => {
              void draft.discard()
              setCart([])
              setNotes('')
              setProductId('')
              setPresentationId('')
              setQuantity(1)
            }}
          >
            Descartar
          </button>
        </div>
      ) : null}

      <form className="ap-stack-12" onSubmit={onSubmit}>
        <div className="ap-field">
          <label className="ap-label" htmlFor="order-customer">
            Establecimiento *
          </label>
          <select
            id="order-customer"
            className="ap-select"
            required
            value={customerId}
            onChange={(event) => setCustomerId(event.target.value)}
          >
            <option value="">Elige un local</option>
            {customers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.tradeName}
              </option>
            ))}
          </select>
          {customers.length === 0 ? (
            <p className="ap-sub" style={{ marginTop: 6 }}>
              Sin cartera.{' '}
              <Link to="/clientes/nuevo" className="ap-linkbtn">
                Registrar local
              </Link>
            </p>
          ) : null}
        </div>

        <PresenceCard
          hasLocal={Boolean(customer)}
          hasPosition={presence.hasPosition}
          gpsLabel={presence.gpsLabel}
          ok={presence.ok}
          unverifiable={presence.unverifiable}
          distanceMeters={presence.distanceMeters}
          accuracy={presence.accuracy}
          message={presence.message}
          refreshing={presence.refreshing}
          onRefresh={() => void presence.refresh()}
          action="pedido"
          flagsReview={false}
        />

        <div className="ap-field">
          <label className="ap-label" htmlFor="order-catalog-q">
            Buscar en catálogo
          </label>
          <input
            id="order-catalog-q"
            className="ap-input"
            value={catalogQuery}
            onChange={(event) => setCatalogQuery(event.target.value)}
            placeholder="Ej. 20W50, Apolo, Overts…"
          />
        </div>

        <div className="ap-field">
          <label className="ap-label" htmlFor="order-product">
            Producto
          </label>
          <select
            id="order-product"
            className="ap-select"
            value={productId}
            onChange={(event) => {
              setProductId(event.target.value)
              setPresentationId('')
            }}
          >
            <option value="">Elige un producto</option>
            {filteredCatalog.map((item) => (
              <option key={item.id} value={item.id}>
                {item.brand ? `${item.brand} · ${item.name}` : item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="ap-field">
          <label className="ap-label" htmlFor="order-presentation">
            Presentación{needsPresentation ? ' *' : ''}
          </label>
          <select
            id="order-presentation"
            className="ap-select"
            value={presentationId}
            onChange={(event) => setPresentationId(event.target.value)}
            disabled={!product?.presentations.length}
          >
            <option value="">
              {product?.presentations.length ? 'Elige una presentación' : 'Sin presentaciones'}
            </option>
            {product?.presentations.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="ap-field">
          <label className="ap-label" htmlFor="order-qty">
            Cantidad
          </label>
          <input
            id="order-qty"
            className="ap-input"
            type="number"
            min={1}
            value={quantity}
            onChange={(event) => setQuantity(Number(event.target.value))}
          />
        </div>

        <button
          className="ap-btn ap-btn-secondary ap-btn-block"
          type="button"
          onClick={addToCart}
          disabled={!productId}
        >
          Agregar al pedido
        </button>

        <div className="ap-field">
          <span className="ap-label">
            Pedido · {cart.length} producto{cart.length === 1 ? '' : 's'} · {cartUnits} und.
          </span>
          {cart.length === 0 ? (
            <p className="ap-sub">Todavía no hay líneas. Agrega productos arriba.</p>
          ) : (
            <ul className="ap-list" style={{ marginTop: 8 }}>
              {cart.map((line) => (
                <li key={line.key} className="ap-listrow">
                  <span className="ap-list-main ap-fill">
                    <span className="ap-list-title">
                      {[line.brand, line.productName].filter(Boolean).join(' · ')}
                    </span>
                    <span className="ap-list-sub">
                      {line.quantity} und.
                      {line.presentationLabel ? ` · ${line.presentationLabel}` : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="ap-iconbtn"
                    aria-label="Quitar"
                    onClick={() => removeFromCart(line.key)}
                  >
                    <Icon name="x" className="od-icon i-18" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="ap-field">
          <label className="ap-label" htmlFor="order-notes">
            Nota
          </label>
          <textarea
            id="order-notes"
            className="ap-textarea"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Opcional: urgencia, referencia…"
          />
        </div>

        {error ? <p className="ap-error is-visible">{error}</p> : null}

        <button
          className="ap-btn ap-btn-primary ap-btn-block"
          type="submit"
          disabled={saving || !customerId || cart.length === 0 || customers.length === 0 || presenceBlocked}
        >
          {saving ? 'Enviando a logística…' : `Registrar pedido (${cartUnits} und.)`}
        </button>
      </form>
    </section>
  )
}
