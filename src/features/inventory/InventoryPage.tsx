import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ClipboardList, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { rpc, useProducts } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { dateTime } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, FullPageSpinner, Input, Modal, PageHeader, Table, Td, Th, Textarea, Field } from '@/components/ui'

interface Count { id: string; status: 'rascunho' | 'aplicada' | 'descartada'; notes: string | null; created_at: string; applied_at: string | null }
interface CountItem { product_id: string; counted_qty: number; system_qty_at_apply: number | null; difference: number | null }

export function InventoryPage() {
  const qc = useQueryClient()
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [notes, setNotes] = useState('')

  const counts = useQuery({
    queryKey: ['inventory_counts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('inventory_counts').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data as Count[]
    },
  })

  async function create() {
    try {
      const id = await rpc<string>('inventory_create', { p_notes: notes || null })
      await qc.invalidateQueries({ queryKey: ['inventory_counts'] })
      setCreating(false); setNotes(''); setOpenId(id)
    } catch (err) { toast.error(errorMessage(err)) }
  }

  if (openId) return <CountEditor countId={openId} onBack={() => setOpenId(null)} />

  return (
    <>
      <PageHeader
        title="Inventário"
        subtitle="Contagem física por modelo. Ao aplicar, o sistema gera as movimentações de inventário inicial ou de ajuste pela diferença."
        actions={<Button onClick={() => setCreating(true)}><Plus className="size-4" /> Nova contagem</Button>}
      />
      <Card>
        {counts.isLoading ? <FullPageSpinner /> : !counts.data?.length ? (
          <EmptyState title="Nenhuma contagem registrada"
            description="Faça a contagem física dos produtos e registre aqui para definir o estoque inicial de cada modelo."
            action={<Button onClick={() => setCreating(true)}><ClipboardList className="size-4" /> Iniciar inventário</Button>} />
        ) : (
          <Table>
            <thead><tr><Th>Criada em</Th><Th>Observações</Th><Th>Status</Th><Th>Aplicada em</Th><Th /></tr></thead>
            <tbody>
              {counts.data.map((c) => (
                <tr key={c.id}>
                  <Td>{dateTime(c.created_at)}</Td>
                  <Td className="text-slate-600">{c.notes || '—'}</Td>
                  <Td>{c.status === 'rascunho' ? <Badge tone="amber">Em contagem</Badge> : c.status === 'aplicada' ? <Badge tone="green">Aplicada</Badge> : <Badge>Descartada</Badge>}</Td>
                  <Td>{dateTime(c.applied_at)}</Td>
                  <Td className="text-right"><Button size="sm" variant={c.status === 'rascunho' ? 'primary' : 'ghost'} onClick={() => setOpenId(c.id)}>{c.status === 'rascunho' ? 'Continuar' : 'Ver'}</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Modal open={creating} onOpenChange={setCreating} title="Nova contagem de inventário">
        <div className="space-y-4">
          <Field label="Observações (opcional)"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: Inventário inicial — contagem do depósito" /></Field>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setCreating(false)}>Cancelar</Button><Button onClick={create}>Criar</Button></div>
        </div>
      </Modal>
    </>
  )
}

function CountEditor({ countId, onBack }: { countId: string; onBack: () => void }) {
  const qc = useQueryClient()
  const products = useProducts({ includeInactive: false })
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  const data = useQuery({
    queryKey: ['inventory_count', countId],
    queryFn: async () => {
      const [c, i] = await Promise.all([
        supabase.from('inventory_counts').select('*').eq('id', countId).single(),
        supabase.from('inventory_count_items').select('product_id, counted_qty, system_qty_at_apply, difference').eq('count_id', countId),
      ])
      if (c.error) throw c.error
      if (i.error) throw i.error
      return { count: c.data as Count, items: new Map((i.data as CountItem[]).map((x) => [x.product_id, x])) }
    },
  })

  if (data.isLoading || products.isLoading) return <FullPageSpinner />
  if (data.error) return <ErrorBox error={errorMessage(data.error)} />
  const { count, items } = data.data!
  const editable = count.status === 'rascunho'

  async function save(productId: string, value: string) {
    const v = value.trim()
    const qty = v === '' ? null : Number(v)
    if (qty !== null && (!Number.isInteger(qty) || qty < 0)) { toast.error('Quantidade inválida'); return }
    if ((items.get(productId)?.counted_qty ?? null) === qty) return
    try {
      await rpc('inventory_set_item', { p_count_id: countId, p_product_id: productId, p_counted_qty: qty })
      await qc.invalidateQueries({ queryKey: ['inventory_count', countId] })
    } catch (err) { toast.error(errorMessage(err)) }
  }

  async function apply() {
    setBusy(true)
    try {
      const changed = await rpc<number>('inventory_apply', { p_count_id: countId })
      toast.success(`Inventário aplicado: ${changed} produto(s) com saldo alterado`)
      await Promise.all(['inventory_count', 'inventory_counts', 'products', 'stock_movements', 'dashboard'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
      setConfirm(false)
    } catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false) }
  }

  async function discard() {
    if (!window.confirm('Descartar esta contagem? Nenhum saldo será alterado.')) return
    try {
      await rpc('inventory_discard', { p_count_id: countId })
      await qc.invalidateQueries({ queryKey: ['inventory_counts'] })
      onBack()
    } catch (err) { toast.error(errorMessage(err)) }
  }

  const list = products.data ?? []
  const counted = list.filter((p) => items.has(p.id))
  const diffs = counted.filter((p) => items.get(p.id)!.counted_qty !== p.stock_qty)

  return (
    <>
      <PageHeader
        title={editable ? 'Contagem em andamento' : 'Contagem de inventário'}
        subtitle={`${count.notes ?? 'Sem observações'} · criada em ${dateTime(count.created_at)}`}
        actions={<>
          <Button variant="outline" onClick={onBack}>Voltar</Button>
          {editable && <Button variant="ghost" onClick={discard}><Trash2 className="size-4" /> Descartar</Button>}
          {editable && <Button onClick={() => setConfirm(true)} disabled={counted.length === 0}><CheckCircle2 className="size-4" /> Aplicar ao estoque</Button>}
        </>}
      />
      <Card>
        <CardHeader title={`${counted.length} de ${list.length} produtos contados`}
          subtitle={editable ? 'Digite a quantidade física contada. Deixe em branco os produtos que não foram contados — eles não serão alterados.' : `Status: ${count.status}`} />
        {list.length === 0 ? <EmptyState art="stock" title="Nenhum produto ativo" description="Cadastre os produtos antes de fazer o inventário." /> : (
          <Table>
            <thead><tr><Th>Produto</Th><Th>SKU</Th><Th className="text-right">Saldo no sistema</Th><Th className="text-right">Contado</Th><Th className="text-right">Diferença</Th></tr></thead>
            <tbody>
              {list.map((p) => {
                const it = items.get(p.id)
                const system = editable ? p.stock_qty : it?.system_qty_at_apply ?? p.stock_qty
                const diff = it ? (editable ? it.counted_qty - p.stock_qty : it.difference ?? 0) : null
                return (
                  <tr key={p.id}>
                    <Td><p className="font-medium">{p.name}</p><p className="text-xs text-slate-500">{p.model}</p></Td>
                    <Td className="font-mono text-xs">{p.sku}</Td>
                    <Td className="tabular text-right">{system}</Td>
                    <Td className="text-right">
                      {editable ? (
                        <Input type="number" min={0} inputMode="numeric" className="ml-auto w-24 text-right"
                          value={drafts[p.id] ?? (it ? String(it.counted_qty) : '')}
                          onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                          onBlur={(e) => void save(p.id, e.target.value)} />
                      ) : <span className="tabular">{it?.counted_qty ?? '—'}</span>}
                    </Td>
                    <Td className={cn('tabular text-right font-medium', diff === null ? 'text-slate-300' : diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-rose-600' : 'text-slate-500')}>
                      {diff === null ? '—' : diff > 0 ? `+${diff}` : diff}
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>
      <Modal open={confirm} onOpenChange={setConfirm} title="Aplicar inventário ao estoque?"
        description="Os saldos dos produtos contados serão substituídos pelas quantidades contadas. Esta ação gera movimentações permanentes.">
        <div className="space-y-4">
          <ul className="max-h-60 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-3 text-sm">
            {diffs.length === 0 ? <li className="text-slate-500">Nenhuma diferença — os saldos já conferem.</li> :
              diffs.map((p) => {
                const c = items.get(p.id)!.counted_qty
                return <li key={p.id} className="flex justify-between"><span>{p.name} {p.model && `· ${p.model}`}</span><span className="tabular">{p.stock_qty} → <strong>{c}</strong></span></li>
              })}
          </ul>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setConfirm(false)}>Voltar</Button><Button loading={busy} onClick={apply}>Confirmar e aplicar</Button></div>
        </div>
      </Modal>
    </>
  )
}
