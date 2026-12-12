import { useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownToLine, ArrowUpFromLine, Download, Search, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { rpc, useProductCosts, useProducts } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { MovementType, Product, StockMovement } from '@/lib/types'
import { dateTime, int, money, movementLabel, parseMoney, isoDate } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { exportCsv } from '@/lib/export'
import { cn } from '@/lib/utils'
import { Badge, Button, Card, EmptyState, ErrorBox, Field, FullPageSpinner, Input, Modal, PageHeader, Select, StatCard, Table, Td, Textarea, Th } from '@/components/ui'

export function StockPage() {
  const { isAdmin } = useAuth()
  return isAdmin ? <AdminStock /> : <SellerStock />
}

// ---------------- Vendedor: consulta de disponibilidade ----------------
function SellerStock() {
  const products = useProducts()
  const [search, setSearch] = useState('')
  const rows = (products.data ?? []).filter((p) => `${p.name} ${p.model} ${p.sku}`.toLowerCase().includes(search.toLowerCase()))
  return (
    <>
      <PageHeader title="Estoque disponível" subtitle="Quantidades atualizadas em tempo real, compartilhadas por toda a equipe." />
      <Card>
        <div className="border-b border-slate-100 p-4">
          <Input placeholder="Buscar produto" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {products.isLoading ? <FullPageSpinner /> : rows.length === 0 ? <EmptyState art="stock" title="Nenhum produto disponível" /> : (
          <ul className="divide-y divide-slate-100">
            {rows.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="text-xs text-slate-500">{[p.model, p.sku].filter(Boolean).join(' · ')} · {money(p.sale_price)}</p>
                </div>
                <div className="text-right">
                  <p className={cn('tabular text-lg font-semibold', p.stock_qty === 0 ? 'text-rose-600' : p.stock_qty <= p.min_stock ? 'text-amber-600' : 'text-slate-900')}>{int(p.stock_qty)}</p>
                  <p className="text-xs text-slate-500">{p.stock_qty === 0 ? 'Esgotado' : 'unidades'}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}

// ---------------- Admin ----------------
function AdminStock() {
  const [tab, setTab] = useState<'saldos' | 'movimentacoes'>('saldos')
  return (
    <>
      <PageHeader title="Estoque" subtitle="Entradas, saídas, ajustes, perdas e histórico completo de movimentações." />
      <div className="mb-4 inline-flex rounded-lg border border-slate-200 bg-white p-1">
        {(['saldos', 'movimentacoes'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={cn('rounded-md px-4 py-1.5 text-sm font-medium', tab === t ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-50')}>
            {t === 'saldos' ? 'Saldos' : 'Movimentações'}
          </button>
        ))}
      </div>
      {tab === 'saldos' ? <Balances /> : <Movements />}
    </>
  )
}

function Balances() {
  const products = useProducts({ includeInactive: false })
  const costs = useProductCosts(true)
  const [search, setSearch] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [action, setAction] = useState<{ product: Product; mode: 'entrada' | 'saida' | 'ajuste' } | null>(null)
  // Quanto de cada produto está com cada vendedor (tela Estoque por vendedor)
  const sellerStock = useQuery({
    queryKey: ['seller_stock'],
    queryFn: () => rpc<{ seller_id: string; seller_name: string; product_id: string; em_maos: number }[]>('seller_stock_balances'),
  })
  const { sellers, inHand } = useMemo(() => {
    const names = new Map<string, string>()
    const hand = new Map<string, Map<string, number>>()
    for (const r of sellerStock.data ?? []) {
      names.set(r.seller_id, r.seller_name)
      if (!hand.has(r.product_id)) hand.set(r.product_id, new Map())
      hand.get(r.product_id)!.set(r.seller_id, Math.max(r.em_maos, 0))
    }
    return { sellers: [...names.entries()].map(([id, name]) => ({ id, name })), inHand: hand }
  }, [sellerStock.data])

  const list = products.data ?? []
  const totals = useMemo(() => list.reduce((acc, p) => {
    acc.units += p.stock_qty
    acc.cost += p.stock_qty * (costs.data?.get(p.id) ?? 0)
    acc.potential += p.stock_qty * p.sale_price
    if (p.stock_qty <= p.min_stock) acc.low += 1
    return acc
  }, { units: 0, cost: 0, potential: 0, low: 0 }), [list, costs.data])

  const rows = list.filter((p) => (!onlyLow || p.stock_qty <= p.min_stock) &&
    `${p.name} ${p.model} ${p.sku}`.toLowerCase().includes(search.toLowerCase()))

  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Unidades em estoque" value={int(totals.units)} />
        <StatCard label="Valor pelo custo" value={money(totals.cost)} />
        <StatCard label="Valor potencial de venda" value={money(totals.potential)} tone="brand" />
        <StatCard label="Abaixo do mínimo" value={int(totals.low)} tone={totals.low ? 'warning' : 'default'} />
      </div>
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Buscar produto" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} className="size-4 accent-brand-700" />
            Somente estoque baixo
          </label>
        </div>
        {products.isLoading ? <FullPageSpinner /> : rows.length === 0 ? (
          <EmptyState art="stock" title="Nenhum produto" description="Cadastre produtos e lance o inventário inicial para ver os saldos." />
        ) : (
          <Table>
            <thead><tr><Th>Produto</Th><Th>SKU</Th><Th className="text-right">Total</Th>
              {sellers.map((v) => <Th key={v.id} className="text-right">{v.name.split(" ")[0]}</Th>)}
              <Th className="text-right">Mínimo</Th><Th className="text-right">Valor (custo)</Th><Th className="text-right">Ações</Th></tr></thead>
            <tbody>
              {rows.map((p) => {
                const low = p.stock_qty <= p.min_stock
                return (
                  <tr key={p.id}>
                    <Td><p className="font-medium">{p.name}</p><p className="text-xs text-slate-500">{p.model}</p></Td>
                    <Td className="font-mono text-xs">{p.sku}</Td>
                    <Td className="tabular text-right">
                      <span className={cn('font-semibold', low && 'text-amber-600')}>{int(p.stock_qty)}</span>
                      {low && <Badge tone="amber">{p.stock_qty === 0 ? 'Zerado' : 'Baixo'}</Badge>}
                    </Td>
                    {sellers.map((v) => {
                      const n = inHand.get(p.id)?.get(v.id) ?? 0
                      return <Td key={v.id} className={cn('tabular text-right', n > 0 ? 'font-medium text-brand-700' : 'text-slate-400')}>{int(n)}</Td>
                    })}
                    <Td className="tabular text-right">{p.min_stock}</Td>
                    <Td className="tabular text-right">{money(p.stock_qty * (costs.data?.get(p.id) ?? 0))}</Td>
                    <Td className="text-right whitespace-nowrap">
                      <Button size="sm" variant="subtle" onClick={() => setAction({ product: p, mode: 'entrada' })}><ArrowDownToLine className="size-4" /> Entrada</Button>{' '}
                      <Button size="sm" variant="outline" onClick={() => setAction({ product: p, mode: 'saida' })}><ArrowUpFromLine className="size-4" /> Saída</Button>{' '}
                      <Button size="sm" variant="ghost" onClick={() => setAction({ product: p, mode: 'ajuste' })}><SlidersHorizontal className="size-4" /> Ajuste</Button>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {action && <MovementModal product={action.product} mode={action.mode} currentCost={costs.data?.get(action.product.id)}
        sellers={sellers} sellerQty={(sellerId) => inHand.get(action.product.id)?.get(sellerId) ?? 0} onClose={() => setAction(null)} />}
    </>
  )
}

// Não existe escritório: todo o estoque está com algum vendedor.
// Cada movimentação escolhe o vendedor e atualiza o total da empresa e o saldo dele juntos.
function MovementModal({ product, mode, currentCost, sellers, sellerQty, onClose }: {
  product: Product; mode: 'entrada' | 'saida' | 'ajuste'; currentCost?: number
  sellers: { id: string; name: string }[]; sellerQty: (sellerId: string) => number; onClose: () => void
}) {
  const qc = useQueryClient()
  const [type, setType] = useState<MovementType>(mode === 'saida' ? 'saida' : mode)
  const [sellerId, setSellerId] = useState('')
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState('')
  const [newCost, setNewCost] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const n = Number(qty)
  const current = sellerId ? sellerQty(sellerId) : 0
  const sellerName = sellers.find((v) => v.id === sellerId)?.name ?? ''
  const resulting = mode === 'ajuste' ? n : mode === 'entrada' ? current + n : current - n

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!sellerId) return setError('Escolha o vendedor.')
    if (!Number.isInteger(n) || n < 0 || (mode !== 'ajuste' && n === 0)) return setError('Quantidade inválida.')
    if (!reason.trim()) return setError('Informe o motivo.')
    if (resulting < 0) return setError(`${sellerName} tem apenas ${current} un. em mãos.`)
    setBusy(true)
    try {
      const note = reason.trim()
      const move = (kind: 'entrega' | 'devolucao', q: number) =>
        rpc('seller_stock_register', { p_seller_id: sellerId, p_product_id: product.id, p_kind: kind, p_quantity: q, p_note: note })
      if (mode === 'entrada') {
        const cost = newCost.trim() ? parseMoney(newCost) : null
        if (cost !== null && (!Number.isFinite(cost) || cost < 0)) { setBusy(false); return setError('Custo inválido.') }
        await rpc('stock_register', { p_product_id: product.id, p_type: 'entrada', p_quantity: n, p_reason: note, p_new_unit_cost: cost })
        await move('entrega', n)
      } else if (mode === 'saida') {
        await move('devolucao', n)
        await rpc('stock_register', { p_product_id: product.id, p_type: type, p_quantity: n, p_reason: note, p_new_unit_cost: null })
      } else {
        const diff = n - current
        if (diff > 0) {
          await rpc('stock_adjust', { p_product_id: product.id, p_new_qty: product.stock_qty + diff, p_reason: note })
          await move('entrega', diff)
        } else if (diff < 0) {
          await move('devolucao', -diff)
          await rpc('stock_adjust', { p_product_id: product.id, p_new_qty: product.stock_qty + diff, p_reason: note })
        }
      }
      toast.success('Movimentação registrada')
      await Promise.all(['products', 'stock_movements', 'product_costs', 'dashboard', 'seller_stock', 'seller_stock_movements'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
      onClose()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  const title = mode === 'entrada' ? 'Entrada de mercadoria' : mode === 'saida' ? 'Saída / perda / avaria' : 'Ajuste manual de saldo'
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={title} description={`${product.name} ${product.model ? `· ${product.model}` : ''} — total da empresa: ${product.stock_qty} un.`}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <ErrorBox error={error} />}
        <Field label="Vendedor" hint={sellerId ? `${sellerName} tem ${current} un. em mãos` : undefined}>
          <Select value={sellerId} onChange={(e) => setSellerId(e.target.value)} required>
            <option value="">Escolha o vendedor</option>
            {sellers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </Select>
        </Field>
        {mode === 'saida' && (
          <Field label="Tipo">
            <Select value={type} onChange={(e) => setType(e.target.value as MovementType)}>
              <option value="saida">Saída (brinde, uso interno, devolução ao fornecedor…)</option>
              <option value="perda">Perda / extravio</option>
              <option value="avaria">Produto danificado</option>
            </Select>
          </Field>
        )}
        <Field label={mode === 'ajuste' ? 'Nova quantidade com o vendedor (contagem real)' : 'Quantidade'}>
          <Input type="number" inputMode="numeric" min={0} required value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
        </Field>
        {mode === 'entrada' && (
          <Field label="Novo custo unitário (opcional)" hint={`Custo atual: ${currentCost !== undefined ? money(currentCost) : 'não definido'}. Preencha apenas se o custo de aquisição mudou.`}>
            <Input inputMode="decimal" value={newCost} onChange={(e) => setNewCost(e.target.value)} placeholder="Ex.: 13,00" />
          </Field>
        )}
        <Field label="Motivo"><Textarea required value={reason} onChange={(e) => setReason(e.target.value)} placeholder={mode === 'entrada' ? 'Ex.: Compra do fornecedor X, NF 123' : 'Descreva o motivo'} /></Field>
        {sellerId && qty !== '' && Number.isInteger(n) && (
          <p className={cn('rounded-lg px-3 py-2 text-sm', resulting < 0 ? 'bg-rose-50 text-rose-700' : 'bg-slate-50 text-slate-600')}>
            {sellerName} fica com <strong>{resulting}</strong> un.{resulting < 0 && ' — não pode ficar negativo.'}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy} disabled={resulting < 0}>Registrar</Button>
        </div>
      </form>
    </Modal>
  )
}

function Movements() {
  const products = useProducts({ includeInactive: true })
  const [productId, setProductId] = useState('')
  const [type, setType] = useState('')
  const [from, setFrom] = useState(isoDate(new Date(Date.now() - 30 * 864e5)))
  const [to, setTo] = useState(isoDate(new Date()))

  const q = useQuery({
    queryKey: ['stock_movements', productId, type, from, to],
    queryFn: async () => {
      let query = supabase.from('stock_movements')
        .select('*, products(name, model, sku), author:profiles!stock_movements_created_by_fkey(full_name)')
        .gte('created_at', new Date(`${from}T00:00:00`).toISOString())
        .lt('created_at', new Date(new Date(`${to}T00:00:00`).getTime() + 864e5).toISOString())
        .order('created_at', { ascending: false })
        .limit(1000)
      if (productId) query = query.eq('product_id', productId)
      if (type) query = query.eq('type', type)
      const { data, error } = await query
      if (error) throw error
      return data as StockMovement[]
    },
  })

  function onExport() {
    exportCsv(q.data ?? [], [
      { header: 'Data/hora', value: (m) => dateTime(m.created_at) },
      { header: 'Produto', value: (m) => m.products?.name },
      { header: 'Modelo', value: (m) => m.products?.model },
      { header: 'SKU', value: (m) => m.products?.sku },
      { header: 'Tipo', value: (m) => movementLabel[m.type] },
      { header: 'Quantidade', value: (m) => m.quantity },
      { header: 'Saldo após', value: (m) => m.balance_after },
      { header: 'Custo unitário', value: (m) => m.unit_cost_snapshot },
      { header: 'Motivo', value: (m) => m.reason },
      { header: 'Responsável', value: (m) => m.author?.full_name },
    ], `movimentacoes_${from}_${to}`)
  }

  return (
    <Card>
      <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
          <option value="">Todos os produtos</option>
          {products.data?.map((p) => <option key={p.id} value={p.id}>{p.name} {p.model && `· ${p.model}`}</option>)}
        </Select>
        <Select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Todos os tipos</option>
          {Object.entries(movementLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <Button variant="outline" onClick={onExport} disabled={!q.data?.length}><Download className="size-4" /> Exportar CSV</Button>
      </div>
      {q.isLoading ? <FullPageSpinner /> : q.error ? <div className="p-4"><ErrorBox error={errorMessage(q.error)} /></div> :
        !q.data?.length ? <EmptyState title="Nenhuma movimentação no período" /> : (
          <Table>
            <thead><tr><Th>Data/hora</Th><Th>Produto</Th><Th>Tipo</Th><Th className="text-right">Qtd.</Th><Th className="text-right">Saldo</Th><Th>Motivo</Th><Th>Responsável</Th></tr></thead>
            <tbody>
              {q.data.map((m) => (
                <tr key={m.id}>
                  <Td className="whitespace-nowrap text-slate-600">{dateTime(m.created_at)}</Td>
                  <Td><p className="font-medium">{m.products?.name}</p><p className="text-xs text-slate-500">{m.products?.sku}</p></Td>
                  <Td><Badge tone={m.quantity > 0 ? 'green' : m.type === 'venda' ? 'brand' : 'amber'}>{movementLabel[m.type]}</Badge></Td>
                  <Td className={cn('tabular text-right font-semibold', m.quantity > 0 ? 'text-emerald-700' : 'text-rose-600')}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</Td>
                  <Td className="tabular text-right">{m.balance_after}</Td>
                  <Td className="max-w-xs whitespace-normal text-slate-600">{m.reason}</Td>
                  <Td>{m.author?.full_name}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
    </Card>
  )
}
