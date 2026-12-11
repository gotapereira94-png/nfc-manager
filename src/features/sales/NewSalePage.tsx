import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Minus, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { rpc, useProducts } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { PAYMENT_METHODS, type PaymentMethod, type Product, type SaleChannel } from '@/lib/types'
import { money, parseMoney, paymentMethodLabel } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { Lottie } from '@/components/Lottie'
import { Button, Card, CardHeader, EmptyState, ErrorBox, Field, FullPageSpinner, Input, PageHeader, Textarea } from '@/components/ui'

interface CartLine { product: Product; quantity: number; discount: string; unitPrice: string }
type PayMode = 'total' | 'parcial' | 'pendente'

export function NewSalePage() {
  const { isAdmin, profile } = useAuth()
  const qc = useQueryClient()
  const products = useProducts()
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [channel, setChannel] = useState<SaleChannel>('presencial')
  const [method, setMethod] = useState<PaymentMethod>('pix')
  const [payMode, setPayMode] = useState<PayMode>('total')
  const [partial, setPartial] = useState('')
  const [customer, setCustomer] = useState('')
  const [notes, setNotes] = useState('')
  const [commission, setCommission] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ id: string; number: number; total: number } | null>(null)

  const available = useMemo(() => (products.data ?? []).filter((p) =>
    `${p.name} ${p.model} ${p.sku}`.toLowerCase().includes(search.toLowerCase())), [products.data, search])

  const lines = cart.map((l) => {
    const price = isAdmin ? parseMoney(l.unitPrice) : Number(l.product.sale_price)
    const discount = l.discount.trim() ? parseMoney(l.discount) : 0
    const gross = l.quantity * (Number.isFinite(price) ? price : 0)
    return { ...l, price, discountValue: Number.isFinite(discount) ? discount : NaN, gross, total: gross - (Number.isFinite(discount) ? discount : 0) }
  })
  const subtotal = lines.reduce((s, l) => s + l.gross, 0)
  const discountTotal = lines.reduce((s, l) => s + (Number.isFinite(l.discountValue) ? l.discountValue : 0), 0)
  const total = subtotal - discountTotal
  const commissionPct = commission.trim() ? parseMoney(commission) : 0
  const commissionValue = Number.isFinite(commissionPct) ? Math.round(total * commissionPct) / 100 : 0

  function add(p: Product) {
    setCart((c) => {
      const ex = c.find((l) => l.product.id === p.id)
      if (ex) return c.map((l) => l.product.id === p.id ? { ...l, quantity: Math.min(l.quantity + 1, p.stock_qty) } : l)
      return [...c, { product: p, quantity: 1, discount: '', unitPrice: String(p.sale_price).replace('.', ',') }]
    })
  }
  const update = (id: string, patch: Partial<CartLine>) => setCart((c) => c.map((l) => l.product.id === id ? { ...l, ...patch } : l))
  const remove = (id: string) => setCart((c) => c.filter((l) => l.product.id !== id))

  function reset() {
    setCart([]); setCustomer(''); setNotes(''); setCommission(''); setPartial(''); setPayMode('total'); setError(''); setDone(null)
  }

  async function submit() {
    setError('')
    if (cart.length === 0) return setError('Adicione ao menos um produto.')
    for (const l of lines) {
      if (!Number.isFinite(l.price) || l.price < 0) return setError(`Preço inválido em ${l.product.name}.`)
      if (!Number.isFinite(l.discountValue) || l.discountValue < 0) return setError(`Desconto inválido em ${l.product.name}.`)
      if (l.discountValue > l.gross) return setError(`Desconto maior que o valor do item ${l.product.name}.`)
      if (l.quantity > l.product.stock_qty) return setError(`Estoque insuficiente para ${l.product.name}.`)
    }
    if (!Number.isFinite(commissionPct) || commissionPct < 0 || commissionPct > 100) return setError('Comissão inválida: informe um percentual entre 0 e 100.')
    const paid = payMode === 'total' ? total : payMode === 'parcial' ? parseMoney(partial) : 0
    if (!Number.isFinite(paid) || paid < 0 || paid > total + 0.001) return setError('Valor recebido inválido.')
    if (payMode === 'parcial' && (paid <= 0 || paid >= total)) return setError('No pagamento parcial, informe um valor maior que zero e menor que o total.')

    setBusy(true)
    try {
      const id = await rpc<string>('create_sale', {
        p_items: lines.map((l) => ({
          product_id: l.product.id, quantity: l.quantity, discount: l.discountValue,
          ...(isAdmin ? { unit_price: l.price } : {}),
        })),
        p_channel: channel, p_payment_method: method, p_amount_paid: Math.round(paid * 100) / 100,
        p_customer_name: customer || null, p_notes: notes || null,
        p_commission_pct: Math.round(commissionPct * 100) / 100,
      })
      const { data } = await supabase.from('sales').select('sale_number, total').eq('id', id).single()
      setDone({ id, number: data?.sale_number ?? 0, total: Number(data?.total ?? total) })
      toast.success('Venda registrada')
      await Promise.all(['products', 'sales', 'dashboard', 'seller_summary'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
    } catch (err) {
      setError(errorMessage(err))
      void qc.invalidateQueries({ queryKey: ['products'] }) // estoque pode ter mudado por outra venda
    } finally { setBusy(false) }
  }

  if (done) {
    return (
      <div className="mx-auto max-w-md pt-6 text-center">
        <Lottie name="nfc-ok" loop={false} label="Venda registrada" className="mx-auto h-44 w-60" />
        <h1 className="mt-2 text-[32px] font-medium tracking-[-0.03em] text-navy">Venda #{done.number} registrada</h1>
        <p className="mt-1 text-slate-500">Total de {money(done.total)} · vendedor: {profile?.full_name}</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button size="lg" onClick={reset}><Plus className="size-4" /> Nova venda</Button>
          <Link to={`/vendas/${done.id}`}><Button size="lg" variant="outline" className="w-full">Ver detalhes</Button></Link>
        </div>
      </div>
    )
  }

  return (
    <>
      <PageHeader title="Nova venda" subtitle={`Registrada em nome de ${profile?.full_name}`} />
      <div className="grid gap-5 lg:grid-cols-5">
        {/* Produtos */}
        <Card className="lg:col-span-3">
          <CardHeader title="1. Produtos" subtitle="Toque para adicionar. Apenas itens ativos com estoque." />
          <div className="p-4 pb-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input className="pl-9" placeholder="Buscar por nome, modelo ou SKU" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          {products.isLoading ? <FullPageSpinner /> : available.length === 0 ? <EmptyState art="stock" title="Nenhum produto encontrado" /> : (
            <div className="grid max-h-[28rem] gap-2 overflow-y-auto p-4 pt-2 sm:grid-cols-2">
              {available.map((p) => {
                const inCart = cart.find((l) => l.product.id === p.id)?.quantity ?? 0
                const out = p.stock_qty - inCart <= 0
                return (
                  <button key={p.id} type="button" disabled={out} onClick={() => add(p)}
                    className={cn('flex items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors',
                      inCart ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:border-brand-200 hover:bg-slate-50',
                      out && 'cursor-not-allowed opacity-50')}>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{p.name}</p>
                      <p className="truncate text-xs text-slate-500">{p.model || p.sku}</p>
                      <p className="mt-1 text-sm font-semibold text-brand-700">{money(p.sale_price)}</p>
                    </div>
                    <div className="text-right text-xs">
                      <p className={cn('font-semibold', p.stock_qty === 0 ? 'text-rose-600' : 'text-slate-700')}>{p.stock_qty === 0 ? 'Esgotado' : `${p.stock_qty} disp.`}</p>
                      {inCart > 0 && <p className="mt-1 rounded-full bg-brand-700 px-2 py-0.5 text-white">{inCart} no carrinho</p>}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </Card>

        {/* Carrinho e pagamento */}
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="2. Itens" subtitle={cart.length ? `${cart.reduce((s, l) => s + l.quantity, 0)} unidade(s)` : undefined} />
            {cart.length === 0 ? (
              <EmptyState art="nfc-tap" title="Carrinho vazio" description="Toque nos produtos ao lado para adicionar." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {lines.map((l) => (
                  <li key={l.product.id} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><p className="truncate text-sm font-medium">{l.product.name}</p><p className="text-xs text-slate-500">{l.product.model}</p></div>
                      <button onClick={() => remove(l.product.id)} className="rounded p-1 text-slate-400 hover:text-rose-600" aria-label="Remover"><Trash2 className="size-4" /></button>
                    </div>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="flex items-center rounded-lg border border-slate-300">
                        <button type="button" className="p-2 text-slate-600 disabled:opacity-30" disabled={l.quantity <= 1} onClick={() => update(l.product.id, { quantity: l.quantity - 1 })} aria-label="Diminuir"><Minus className="size-4" /></button>
                        <span className="tabular w-8 text-center text-sm font-semibold">{l.quantity}</span>
                        <button type="button" className="p-2 text-slate-600 disabled:opacity-30" disabled={l.quantity >= l.product.stock_qty} onClick={() => update(l.product.id, { quantity: l.quantity + 1 })} aria-label="Aumentar"><Plus className="size-4" /></button>
                      </div>
                      {isAdmin && (
                        <label className="w-24 text-xs text-slate-500">Preço un.
                          <Input inputMode="decimal" className="h-9" value={l.unitPrice} onChange={(e) => update(l.product.id, { unitPrice: e.target.value })} />
                        </label>
                      )}
                      <label className="w-24 text-xs text-slate-500">Desconto R$
                        <Input inputMode="decimal" className="h-9" placeholder="0,00" value={l.discount} onChange={(e) => update(l.product.id, { discount: e.target.value })} />
                      </label>
                      <p className="tabular ml-auto text-sm font-semibold">{money(l.total)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-4 p-4">
            <h3 className="text-sm font-semibold">3. Pagamento</h3>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500">Canal</p>
              <Segmented value={channel} onChange={setChannel} options={[['presencial', 'Presencial'], ['online', 'Online']]} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500">Forma de pagamento</p>
              <div className="flex flex-wrap gap-2">
                {PAYMENT_METHODS.map((m) => (
                  <button key={m} type="button" onClick={() => setMethod(m)}
                    className={cn('rounded-full border px-3 py-1.5 text-sm', method === m ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50')}>
                    {paymentMethodLabel[m]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500">Recebimento</p>
              <Segmented value={payMode} onChange={setPayMode} options={[['total', 'Pago'], ['parcial', 'Parcial'], ['pendente', 'Pendente']]} />
              {payMode === 'parcial' && <Input className="mt-2" inputMode="decimal" placeholder="Valor recebido agora (R$)" value={partial} onChange={(e) => setPartial(e.target.value)} />}
              {payMode === 'pendente' && <p className="mt-2 text-xs text-amber-700">A venda ficará pendente e não conta como dinheiro recebido.</p>}
            </div>
            <Field label="Estabelecimento"><Input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Nome do estabelecimento" /></Field>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500">Comissão (opcional)</p>
              <div className="flex items-center gap-2">
                <div className="relative w-28">
                  <Input inputMode="decimal" className="pr-7" placeholder="0" value={commission} onChange={(e) => setCommission(e.target.value)} aria-label="Comissão em porcentagem" />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>
                </div>
                {commissionValue > 0 && <p className="text-xs text-slate-500">= {money(commissionValue)} sobre o total</p>}
              </div>
              <p className="mt-1 text-xs text-slate-400">Custo da venda; não altera o valor cobrado do cliente.</p>
            </div>
            <Field label="Observações (opcional)"><Textarea className="min-h-14" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </Card>

          <Card className="sticky bottom-3 space-y-3 p-4 shadow-lg lg:static lg:shadow-sm">
            {error && <ErrorBox error={error} />}
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-slate-500"><span>Subtotal</span><span className="tabular">{money(subtotal)}</span></div>
              {discountTotal > 0 && <div className="flex justify-between text-slate-500"><span>Descontos</span><span className="tabular">− {money(discountTotal)}</span></div>}
              <div className="flex justify-between text-lg font-semibold"><span>Total</span><span className="tabular">{money(total)}</span></div>
              {commissionValue > 0 && <div className="flex justify-between text-xs text-slate-500"><span>Comissão ({commission.trim()}%)</span><span className="tabular">{money(commissionValue)}</span></div>}
            </div>
            <Button size="lg" className="w-full" loading={busy} disabled={!cart.length} onClick={submit}>
              <ShoppingCart className="size-5" /> Confirmar venda
            </Button>
          </Card>
        </div>
      </div>
    </>
  )
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="grid rounded-lg border border-slate-200 bg-slate-50 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map(([v, label]) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          className={cn('rounded-md py-2 text-sm font-medium', value === v ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600')}>
          {label}
        </button>
      ))}
    </div>
  )
}
