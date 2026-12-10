import { useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownToLine, ArrowUpFromLine, Boxes, PackageCheck, Users } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { rpc, useProducts, useProfiles } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { dateTime, int } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, Field, FullPageSpinner, Input, Modal, PageHeader, Select, StatCard, Table, Td, Textarea, Th } from '@/components/ui'

interface BalanceRow {
  seller_id: string; seller_name: string; product_id: string; product_name: string; product_model: string
  product_sku: string; entregue: number; devolvido: number; vendido: number; em_maos: number
}
interface SellerMovement {
  id: string; seller_id: string; product_id: string; kind: 'entrega' | 'devolucao'; quantity: number; note: string | null; created_at: string
}

const productLabel = (r: { product_name: string; product_model: string }) =>
  r.product_model && r.product_model !== r.product_name ? `${r.product_name} · ${r.product_model}` : r.product_name

function useBalances() {
  return useQuery({ queryKey: ['seller_stock'], queryFn: () => rpc<BalanceRow[]>('seller_stock_balances') })
}

export function SellerStockPage() {
  const { isAdmin } = useAuth()
  return isAdmin ? <AdminSellerStock /> : <MySellerStock />
}

// ---------------- Vendedor: o que está comigo ----------------
function MySellerStock() {
  const q = useBalances()
  const rows = (q.data ?? []).filter((r) => r.entregue > 0 || r.vendido > 0)
  const inHand = rows.reduce((s, r) => s + Math.max(r.em_maos, 0), 0)
  return (
    <>
      <PageHeader title="Meu estoque" subtitle="Unidades que a STARTAP entregou para você vender. Cada venda registrada desconta daqui." />
      {q.isLoading ? <FullPageSpinner /> : q.error ? <ErrorBox error={errorMessage(q.error)} /> : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2">
            <StatCard label="Comigo agora" value={`${int(inHand)} un.`} accent="blue" icon={<PackageCheck className="size-4" />} />
            <StatCard label="Vendidas" value={`${int(rows.reduce((s, r) => s + r.vendido, 0))} un.`} accent="green" />
          </div>
          <Card>
            {rows.length === 0 ? <EmptyState art="stock" title="Nenhuma unidade com você" description="Quando o administrador registrar uma entrega, ela aparece aqui." /> : (
              <BalanceTable rows={rows} />
            )}
          </Card>
        </>
      )}
    </>
  )
}

// ---------------- Administrador: visão geral ----------------
function AdminSellerStock() {
  const q = useBalances()
  const products = useProducts()
  const profiles = useProfiles()
  const moves = useQuery({
    queryKey: ['seller_stock_movements'],
    queryFn: async () => {
      const { data, error } = await supabase.from('seller_stock_movements').select('*').order('created_at', { ascending: false }).limit(20)
      if (error) throw error
      return data as SellerMovement[]
    },
  })
  const [action, setAction] = useState<{ sellerId: string; kind: 'entrega' | 'devolucao' } | null>(null)

  const bySeller = useMemo(() => {
    const m = new Map<string, { name: string; rows: BalanceRow[] }>()
    for (const r of q.data ?? []) {
      if (!m.has(r.seller_id)) m.set(r.seller_id, { name: r.seller_name, rows: [] })
      m.get(r.seller_id)!.rows.push(r)
    }
    return [...m.entries()]
  }, [q.data])

  const totalStock = (products.data ?? []).reduce((s, p) => s + p.stock_qty, 0)
  const withSellers = (q.data ?? []).reduce((s, r) => s + Math.max(r.em_maos, 0), 0)
  const names = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name]))
  const prodNames = new Map((products.data ?? []).map((p) => [p.id, productLabel({ product_name: p.name, product_model: p.model })]))

  if (q.isLoading || products.isLoading) return <FullPageSpinner />
  if (q.error) return <ErrorBox error={errorMessage(q.error)} />

  return (
    <>
      <PageHeader title="Estoque por vendedor" subtitle="Registre o que cada vendedor leva e acompanhe quanto ainda está com cada um. As vendas descontam automaticamente." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Estoque total da empresa" value={`${int(totalStock)} un.`} accent="navy" icon={<Boxes className="size-4" />} />
        <StatCard label="Com vendedores" value={`${int(withSellers)} un.`} accent="blue" icon={<Users className="size-4" />} />
        <StatCard label="No escritório" value={`${int(Math.max(totalStock - withSellers, 0))} un.`} accent="green" icon={<PackageCheck className="size-4" />}
          hint="Disponível para entregar" />
      </div>

      {bySeller.length === 0 ? (
        <Card><EmptyState title="Nenhum vendedor cadastrado" description="Crie os logins em Vendedores → Novo vendedor. Eles aparecem aqui automaticamente." /></Card>
      ) : (
        <div className="space-y-6">
          {bySeller.map(([sellerId, s]) => {
            const inHand = s.rows.reduce((t, r) => t + Math.max(r.em_maos, 0), 0)
            const sold = s.rows.reduce((t, r) => t + r.vendido, 0)
            return (
              <Card key={sellerId}>
                <CardHeader
                  title={s.name || 'Vendedor'}
                  subtitle={`${int(inHand)} un. em mãos · ${int(sold)} vendidas`}
                  action={
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => setAction({ sellerId, kind: 'entrega' })}><ArrowUpFromLine className="size-4" /> Entregar</Button>
                      <Button size="sm" variant="outline" onClick={() => setAction({ sellerId, kind: 'devolucao' })}><ArrowDownToLine className="size-4" /> Devolução</Button>
                    </div>
                  }
                />
                <BalanceTable rows={s.rows} />
              </Card>
            )
          })}
        </div>
      )}

      <Card className="mt-6">
        <CardHeader title="Últimas entregas e devoluções" />
        {moves.isLoading ? <FullPageSpinner /> : (moves.data ?? []).length === 0 ? <EmptyState title="Nenhuma movimentação ainda" /> : (
          <ul className="divide-y divide-slate-100">
            {(moves.data ?? []).map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-navy">
                    {m.kind === 'entrega' ? 'Entrega para' : 'Devolução de'} {names.get(m.seller_id) ?? 'vendedor'}
                  </p>
                  <p className="text-xs text-slate-500">{prodNames.get(m.product_id) ?? 'Produto'}{m.note ? ` · ${m.note}` : ''} · {dateTime(m.created_at)}</p>
                </div>
                <Badge tone={m.kind === 'entrega' ? 'blue' : 'amber'}>{m.kind === 'entrega' ? '+' : '−'}{m.quantity} un.</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {action && (
        <SellerMoveModal
          sellerId={action.sellerId}
          sellerName={names.get(action.sellerId) ?? ''}
          kind={action.kind}
          rows={q.data?.filter((r) => r.seller_id === action.sellerId) ?? []}
          officeFree={(productId) => {
            const stock = products.data?.find((p) => p.id === productId)?.stock_qty ?? 0
            const out = (q.data ?? []).filter((r) => r.product_id === productId).reduce((t, r) => t + Math.max(r.em_maos, 0), 0)
            return Math.max(stock - out, 0)
          }}
          onClose={() => setAction(null)}
        />
      )}
    </>
  )
}

function BalanceTable({ rows }: { rows: BalanceRow[] }) {
  return (
    <Table>
      <thead>
        <tr><Th>Produto</Th><Th className="text-right">Entregue</Th><Th className="text-right">Vendido</Th><Th className="text-right">Devolvido</Th><Th className="text-right">Em mãos</Th></tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r) => (
          <tr key={r.product_id}>
            <Td><span className="font-medium text-navy">{productLabel(r)}</span><span className="ml-2 text-xs text-slate-400">{r.product_sku}</span></Td>
            <Td className="text-right tabular">{int(r.entregue)}</Td>
            <Td className="text-right tabular">{int(r.vendido)}</Td>
            <Td className="text-right tabular">{int(r.devolvido)}</Td>
            <Td className="text-right tabular">
              <span className={cn('font-bold', r.em_maos < 0 ? 'text-rose-600' : r.em_maos > 0 ? 'text-brand-700' : 'text-slate-400')}
                title={r.em_maos < 0 ? 'Vendeu mais do que recebeu: registre a entrega que faltou' : undefined}>
                {int(r.em_maos)}
              </span>
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  )
}

function SellerMoveModal({ sellerId, sellerName, kind, rows, officeFree, onClose }: {
  sellerId: string; sellerName: string; kind: 'entrega' | 'devolucao'; rows: BalanceRow[]
  officeFree: (productId: string) => number; onClose: () => void
}) {
  const qc = useQueryClient()
  const options = kind === 'devolucao' ? rows.filter((r) => r.em_maos > 0) : rows
  const [productId, setProductId] = useState(options[0]?.product_id ?? '')
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const row = rows.find((r) => r.product_id === productId)
  const limit = kind === 'entrega' ? officeFree(productId) : Math.max(row?.em_maos ?? 0, 0)
  const n = Number(qty)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!productId) return setError('Escolha o produto.')
    if (!Number.isInteger(n) || n <= 0) return setError('Quantidade inválida.')
    if (n > limit) return setError(kind === 'entrega' ? `Só há ${limit} un. livres no escritório.` : `${sellerName || 'O vendedor'} tem apenas ${limit} un. em mãos.`)
    setBusy(true)
    try {
      await rpc('seller_stock_register', { p_seller_id: sellerId, p_product_id: productId, p_kind: kind, p_quantity: n, p_note: note || null })
      toast.success(kind === 'entrega' ? 'Entrega registrada' : 'Devolução registrada')
      await Promise.all(['seller_stock', 'seller_stock_movements'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
      onClose()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()}
      title={kind === 'entrega' ? `Entregar para ${sellerName}` : `Devolução de ${sellerName}`}
      description={kind === 'entrega' ? 'Unidades que saem do escritório e ficam com o vendedor.' : 'Unidades que o vendedor devolveu ao escritório.'}>
      {options.length === 0 ? (
        <div className="space-y-4">
          <EmptyState title="Nada para devolver" description="Este vendedor não tem unidades em mãos." />
          <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Fechar</Button></div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && <ErrorBox error={error} />}
          <Field label="Produto">
            <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
              {options.map((r) => <option key={r.product_id} value={r.product_id}>{productLabel(r)}</option>)}
            </Select>
          </Field>
          <Field label="Quantidade" hint={kind === 'entrega' ? `${limit} un. livres no escritório` : `${limit} un. com o vendedor`}>
            <Input type="number" inputMode="numeric" min={1} max={limit} required value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
          </Field>
          <Field label="Observação (opcional)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: kit para a feira de sábado" /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={busy} disabled={limit === 0}>Registrar</Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
