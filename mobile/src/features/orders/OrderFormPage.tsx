import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { createSellerOrder, fetchCatalog, type CatalogProduct } from '../../services/orders.ts'
import { getSupabase } from '../../services/supabase.ts'

export function OrderFormPage() {
  const { profile } = useAuth()
  const { customers, findCustomer } = usePortfolio()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const preset = findCustomer(params.get('cliente') ?? undefined)
  const [customerId, setCustomerId] = useState(preset?.id || '')
  const [catalog, setCatalog] = useState<CatalogProduct[]>([])
  const [productId, setProductId] = useState('')
  const [presentationId, setPresentationId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (preset?.id) setCustomerId(preset.id)
  }, [preset?.id])

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) return
    void fetchCatalog(supabase)
      .then(setCatalog)
      .catch((err) => setError(err instanceof Error ? err.message : 'No se pudo leer el catálogo.'))
  }, [])

  const product = useMemo(() => catalog.find((item) => item.id === productId), [catalog, productId])
  const customer = findCustomer(customerId)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const supabase = getSupabase()
    if (!supabase || !profile || !customer || !product) return
    const presentation = product.presentations.find((item) => item.id === presentationId)
    setSaving(true)
    setError(null)
    try {
      await createSellerOrder(supabase, {
        sellerId: profile.id,
        customerId: customer.id,
        clientName: customer.tradeName,
        phone: customer.phone,
        city: customer.city,
        notes,
        productId: product.id,
        productName: product.name,
        brand: product.brand,
        presentationId: presentation?.id || '',
        presentationLabel: presentation?.label || '',
        quantity,
      })
      navigate('/pedidos')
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
              <p className="ap-eyebrow">Pedido de la visita</p>
              <h1 className="ap-title ap-title-sm">Registrar pedido</h1>
            </div>
          </div>
        </div>
      </header>
      <form className="ap-stack-12" onSubmit={onSubmit}>
        <div className="ap-field">
          <label className="ap-label" htmlFor="order-customer">
            Establecimiento
          </label>
          <select id="order-customer" className="ap-select" required value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
            <option value="">Elige un local</option>
            {customers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.tradeName}
              </option>
            ))}
          </select>
        </div>
        <div className="ap-field">
          <label className="ap-label" htmlFor="order-product">
            Producto
          </label>
          <select
            id="order-product"
            className="ap-select"
            required
            value={productId}
            onChange={(event) => {
              setProductId(event.target.value)
              setPresentationId('')
            }}
          >
            <option value="">Elige un producto</option>
            {catalog.map((item) => (
              <option key={item.id} value={item.id}>
                {item.brand ? `${item.brand} · ${item.name}` : item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="ap-field">
          <label className="ap-label" htmlFor="order-presentation">
            Presentación
          </label>
          <select
            id="order-presentation"
            className="ap-select"
            value={presentationId}
            onChange={(event) => setPresentationId(event.target.value)}
            disabled={!product?.presentations.length}
          >
            <option value="">{product?.presentations.length ? 'Elige una presentación' : 'Sin presentaciones'}</option>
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
            required
            value={quantity}
            onChange={(event) => setQuantity(Number(event.target.value))}
          />
        </div>
        <div className="ap-field">
          <label className="ap-label" htmlFor="order-notes">
            Nota
          </label>
          <textarea id="order-notes" className="ap-textarea" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
        {error ? <p className="ap-error is-visible">{error}</p> : null}
        <button className="ap-btn ap-btn-primary ap-btn-block" type="submit" disabled={saving || !customerId || !productId}>
          {saving ? 'Guardando…' : 'Guardar pedido'}
        </button>
      </form>
    </section>
  )
}
