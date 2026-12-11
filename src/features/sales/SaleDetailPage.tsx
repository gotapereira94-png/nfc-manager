import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, Plus, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { rpc, SALE_COLUMNS, SALE_ITEM_COLUMNS } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { PAYMENT_METHODS, type Payment, type PaymentMethod, type Sale, type SaleItem } from '@/lib/types'
import { channelLabel, dateTime, money, parseMoney, paymentMethodLabel, pct } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { Badge, Button, Card, CardHeader, ErrorBox, Field, FullPageSpinner, Input, Modal, PageHeader, PaymentStatusBadge, SaleStatusBadge, Select, Table, Td, Textarea, Th } from '@/components/ui'

export function SaleDetailPage() {
  const { id } = useParams()
  const { isAdmin } = useAuth()
  const [payOpen, setPayOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [refund, setRefund] = useState<Payment | null>(null)

  const q = useQuery({
    queryKey: ['sales', 'detail', id],
    queryFn: async () => {
      const [s, i, p] = await Promise.all([
        supabase.from('sales').select(SALE_COLUMNS).eq('id', id!).maybeSingle(),
        supabase.from('sale_items').select(SALE_ITEM_COLUMNS).eq('sale_id', id!),
        supabase.from('payments').select('*').eq('sale_id', id!).order('paid_at'),
      ])
      if (s.error) throw s.error
      if (i.error) throw i.error
      if (p.error) throw p.error
      let costs = new Map<string, number>()
      if (isAdmin && s.data) {
        const c = await rpc<{ item_id: string; line_cost: number }[]>('sale_costs', { p_sale_id: id })
        costs = new Map(c.map((x) => [x.item_id, Number(x.line_cost)]))
      }
      return { sale: s.data as unknown as Sale | null, items: i.data as SaleItem[], payments: p.data as Payment[], costs }
    },
  })

  if (q.isLoading) return <FullPageSpinner />
  if (q.error) return <ErrorBox error={errorMessage(q.error)} />
  const { sale, items, payments, costs } = q.data!
  if (!sale) return <ErrorBox error="Venda não encontrada ou sem permissão de acesso." />

  const received = payments.reduce((s, p) => s + Number(p.amount), 0)
  const fees = payments.reduce((s, p) => s + Number(p.fee_amount), 0)
  const pending = Math.max(0, Number(sale.total) - received)
  const cogs = [...costs.values()].reduce((a, b) => a + b, 0)
  const refunded = new Set(payments.filter((p) => p.refers_to).map((p) => p.refers_to))

  return (
    <>
      <Link to="/vendas" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="size-4" /> Vendas</Link>
      <PageHeader
        title={`Venda #${sale.sale_number}`}
        subtitle={`${dateTime(sale.created_at)} · vendedor: ${sale.seller?.full_name ?? '—'}`}
        actions={<>
          {sale.status === 'ativa' && pending > 0 && <Button onClick={() => setPayOpen(true)}><Plus className="size-4" /> Registrar recebimento</Button>}
          {isAdmin && sale.status === 'ativa' && <Button variant="danger" onClick={() => setCancelOpen(true)}><Ban className="size-4" /> Cancelar venda</Button>}
        </>}
      />

      {sale.status === 'cancelada' && (
        <div className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <strong>Venda cancelada</strong> em {dateTime(sale.cancelled_at)}. Justificativa: {sale.cancel_reason}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Itens" />
          <Table>
            <thead><tr><Th>Produto</Th><Th className="text-right">Qtd.</Th><Th className="text-right">Preço un.</Th><Th className="text-right">Desconto</Th><Th className="text-right">Total</Th>{isAdmin && <Th className="text-right">Custo</Th>}</tr></thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id}>
                  <Td><p className="font-medium">{it.product_name}</p><p className="text-xs text-slate-500">{[it.product_model, it.product_sku].filter(Boolean).join(' · ')}</p></Td>
                  <Td className="tabular text-right">{it.quantity}</Td>
                  <Td className="tabular text-right">{money(it.unit_price)}</Td>
                  <Td className="tabular text-right">{Number(it.discount) ? `− ${money(it.discount)}` : '—'}</Td>
                  <Td className="tabular text-right font-medium">{money(it.line_total)}</Td>
                  {isAdmin && <Td className="tabular text-right text-slate-500">{money(costs.get(it.id))}</Td>}
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>

        <Card className="space-y-3 p-5 text-sm">
          <Row label="Status"><SaleStatusBadge status={sale.status} /></Row>
          <Row label="Pagamento"><PaymentStatusBadge status={sale.payment_status} /></Row>
          <Row label="Canal">{channelLabel[sale.channel]}</Row>
          <Row label="Forma">{paymentMethodLabel[sale.payment_method]}</Row>
          <Row label="Cliente">{sale.customer_name || '—'}</Row>
          <hr className="border-slate-100" />
          <Row label="Subtotal">{money(sale.subtotal)}</Row>
          <Row label="Descontos">− {money(sale.discount_total)}</Row>
          <Row label={<strong>Total</strong>}><strong className="text-base">{money(sale.total)}</strong></Row>
          {Number(sale.commission_amount) > 0 && <Row label={`Comissão (${String(Number(sale.commission_pct)).replace('.', ',')}%)`}>{money(sale.commission_amount)}</Row>}
          <Row label="Recebido">{money(received)}</Row>
          {sale.status === 'ativa' && <Row label="Pendente"><span className={pending > 0 ? 'font-semibold text-amber-600' : ''}>{money(pending)}</span></Row>}
          {isAdmin && sale.status === 'ativa' && <>
            <hr className="border-slate-100" />
            <Row label="Custo dos produtos">{money(cogs)}</Row>
            <Row label="Taxas">{money(fees)}</Row>
            <Row label="Lucro bruto">{money(Number(sale.total) - cogs - Number(sale.commission_amount ?? 0))} <span className="text-xs text-slate-400">({Number(sale.total) > 0 ? pct((Number(sale.total) - cogs - Number(sale.commission_amount ?? 0)) / Number(sale.total)) : '—'})</span></Row>
          </>}
          {sale.notes && <><hr className="border-slate-100" /><p className="text-slate-600"><span className="text-slate-400">Obs.:</span> {sale.notes}</p></>}
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader title="Recebimentos e estornos" />
        {payments.length === 0 ? <p className="px-5 py-6 text-sm text-slate-500">Nenhum recebimento registrado.</p> : (
          <Table>
            <thead><tr><Th>Data</Th><Th>Tipo</Th><Th>Forma</Th><Th className="text-right">Valor</Th><Th className="text-right">Taxa</Th><Th className="text-right">Líquido</Th><Th>Obs.</Th>{isAdmin && <Th />}</tr></thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <Td className="whitespace-nowrap">{dateTime(p.paid_at)}</Td>
                  <Td>{p.kind === 'estorno' ? <Badge tone="red">Estorno</Badge> : <Badge tone="green">Recebimento</Badge>}</Td>
                  <Td>{paymentMethodLabel[p.method]}</Td>
                  <Td className="tabular text-right">{money(p.amount)}</Td>
                  <Td className="tabular text-right text-slate-500">{money(p.fee_amount)}</Td>
                  <Td className="tabular text-right">{money(p.net_amount)}</Td>
                  <Td className="max-w-xs whitespace-normal text-slate-600">{p.notes || '—'}</Td>
                  {isAdmin && <Td className="text-right">{p.kind === 'recebimento' && !refunded.has(p.id) && sale.status === 'ativa' &&
                    <Button size="sm" variant="ghost" onClick={() => setRefund(p)}><Undo2 className="size-4" /> Estornar</Button>}</Td>}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {payOpen && <PaymentModal saleId={sale.id} pending={pending} defaultMethod={sale.payment_method} isAdmin={isAdmin} onClose={() => setPayOpen(false)} />}
      {cancelOpen && <ReasonModal title={`Cancelar venda #${sale.sale_number}`}
        description="O estoque será devolvido e os recebimentos estornados. A venda permanece no histórico como cancelada."
        confirmLabel="Cancelar venda" onClose={() => setCancelOpen(false)}
        onConfirm={(reason) => rpc('cancel_sale', { p_sale_id: sale.id, p_reason: reason })} />}
      {refund && <ReasonModal title={`Estornar ${money(refund.amount)}`}
        description="Gera um lançamento de estorno. O recebimento original permanece no histórico."
        confirmLabel="Estornar" onClose={() => setRefund(null)}
        onConfirm={(reason) => rpc('refund_payment', { p_payment_id: refund.id, p_reason: reason })} />}
    </>
  )
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3"><span className="text-slate-500">{label}</span><span className="tabular text-right">{children}</span></div>
}

function useInvalidateSales() {
  const qc = useQueryClient()
  return () => Promise.all(['sales', 'products', 'dashboard', 'seller_summary', 'finance'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

function PaymentModal({ saleId, pending, defaultMethod, isAdmin, onClose }: { saleId: string; pending: number; defaultMethod: PaymentMethod; isAdmin: boolean; onClose: () => void }) {
  const invalidate = useInvalidateSales()
  const [amount, setAmount] = useState(pending.toFixed(2).replace('.', ','))
  const [method, setMethod] = useState<PaymentMethod>(defaultMethod)
  const [fee, setFee] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const v = parseMoney(amount)
    if (!Number.isFinite(v) || v <= 0 || v > pending + 0.001) return setError(`Informe um valor entre R$ 0,01 e ${money(pending)}.`)
    const f = fee.trim() ? parseMoney(fee) : null
    if (f !== null && (!Number.isFinite(f) || f < 0 || f > v)) return setError('Taxa inválida.')
    setBusy(true)
    try {
      await rpc('register_payment', { p_sale_id: saleId, p_amount: v, p_method: method, p_notes: notes || null, p_fee_amount: f })
      toast.success('Recebimento registrado')
      await invalidate()
      onClose()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Registrar recebimento" description={`Saldo pendente: ${money(pending)}`}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <ErrorBox error={error} />}
        <Field label="Valor recebido (R$)"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Forma de pagamento">
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{paymentMethodLabel[m]}</option>)}
          </Select>
        </Field>
        {isAdmin && <Field label="Taxa (R$) — opcional" hint="Em branco: calculada pela taxa configurada para a forma de pagamento."><Input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} /></Field>}
        <Field label="Observações"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={busy}>Registrar</Button></div>
      </form>
    </Modal>
  )
}

function ReasonModal({ title, description, confirmLabel, onConfirm, onClose }: {
  title: string; description: string; confirmLabel: string; onConfirm: (reason: string) => Promise<unknown>; onClose: () => void
}) {
  const invalidate = useInvalidateSales()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!reason.trim()) return setError('A justificativa é obrigatória.')
    setBusy(true)
    try { await onConfirm(reason.trim()); toast.success('Operação registrada'); await invalidate(); onClose() }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={title} description={description}>
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox error={error} />}
        <Field label="Justificativa"><Textarea required value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Voltar</Button><Button type="submit" variant="danger" loading={busy}>{confirmLabel}</Button></div>
      </form>
    </Modal>
  )
}
