import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { rpc } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { dateOnly, dateTime, money, parseMoney, paymentMethodLabel, isoDate } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { PeriodPicker, usePeriod } from '@/components/PeriodPicker'
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, Field, FullPageSpinner, Input, Modal, PageHeader, Select, StatCard, Table, Td, Textarea, Th } from '@/components/ui'
import type { PeriodFinancials } from '@/lib/types'

interface FinanceSummary {
  period: PeriodFinancials & { expenses: number; net_profit: number; refunds: number }
  pending_total: number
  by_method: { method: string; received: number; fees: number; net: number; count: number }[]
  expenses_by_category: { category: string; amount: number }[]
  monthly: { month: string; revenue: number; cogs: number; gross_profit: number; received: number; fees: number; expenses: number; net_profit: number }[]
  receivables: { id: string; sale_number: number; created_at: string; customer_name: string | null; seller_name: string; total: number; pending: number }[]
}
interface Expense { id: string; description: string; amount: number; expense_date: string; notes: string | null; voided_at: string | null; void_reason: string | null; category_id: string | null; expense_categories: { name: string } | null }

export function FinancePage() {
  const period = usePeriod('month')
  const q = useQuery({
    queryKey: ['finance', period.from, period.to],
    queryFn: () => rpc<FinanceSummary>('financial_summary', { p_from: period.from, p_to: period.to }),
  })

  return (
    <>
      <PageHeader title="Financeiro" subtitle="Faturamento (vendas), recebimentos (dinheiro que entrou) e lucro, separados." actions={<PeriodPicker {...period} />} />
      {q.isLoading ? <FullPageSpinner /> : q.error ? <ErrorBox error={errorMessage(q.error)} /> : q.data && (() => {
        const p = q.data.period
        return (
          <div className="space-y-5">
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Faturamento</h2>
              <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Vendas brutas" value={money(p.gross_sales)} hint="Antes dos descontos" />
                <StatCard label="Descontos" value={money(p.discounts)} />
                <StatCard label="Faturamento líquido" value={money(p.revenue)} hint={`${p.sales_count} vendas ativas`} tone="brand" />
                <StatCard label="Pendente das vendas do período" value={money(p.pending_of_period_sales)} tone={p.pending_of_period_sales > 0 ? 'warning' : 'default'} />
              </section>
            </div>
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recebimentos (caixa)</h2>
              <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Recebido" value={money(p.received)} hint="Pagamentos − estornos no período" />
                <StatCard label="Taxas de pagamento" value={money(p.fees)} />
                <StatCard label="Recebido líquido" value={money(p.received_net)} tone="positive" />
                <StatCard label="Total a receber (geral)" value={money(q.data.pending_total)} hint={`Estornos no período: ${money(p.refunds)}`} tone={q.data.pending_total > 0 ? 'warning' : 'default'} />
              </section>
            </div>
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Resultado</h2>
              <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Custo dos produtos vendidos" value={money(p.cogs)} />
                <StatCard label="Lucro bruto" value={money(p.gross_profit)} hint="Faturamento − CPV" tone="positive" />
                <StatCard label="Despesas operacionais" value={money(p.expenses)} />
                <StatCard label="Lucro líquido estimado" value={money(p.net_profit)} hint="Lucro bruto − taxas − despesas" tone={p.net_profit < 0 ? 'negative' : 'positive'} />
              </section>
            </div>

            <Card>
              <CardHeader title="Demonstrativo mensal" subtitle="Faturamento e CPV pela data da venda; recebimentos e taxas pela data do pagamento" />
              <Table>
                <thead><tr><Th>Mês</Th><Th className="text-right">Faturamento</Th><Th className="text-right">CPV</Th><Th className="text-right">Lucro bruto</Th><Th className="text-right">Recebido</Th><Th className="text-right">Taxas</Th><Th className="text-right">Despesas</Th><Th className="text-right">Lucro líquido</Th></tr></thead>
                <tbody>
                  {q.data.monthly.map((m) => (
                    <tr key={m.month}>
                      <Td className="font-medium">{m.month.split('-').reverse().join('/')}</Td>
                      <Td className="tabular text-right">{money(m.revenue)}</Td>
                      <Td className="tabular text-right">{money(m.cogs)}</Td>
                      <Td className="tabular text-right">{money(m.gross_profit)}</Td>
                      <Td className="tabular text-right">{money(m.received)}</Td>
                      <Td className="tabular text-right">{money(m.fees)}</Td>
                      <Td className="tabular text-right">{money(m.expenses)}</Td>
                      <Td className={`tabular text-right font-semibold ${m.net_profit < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{money(m.net_profit)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader title="Recebimentos por forma de pagamento" />
                {q.data.by_method.length ? (
                  <Table>
                    <thead><tr><Th>Forma</Th><Th className="text-right">Lanç.</Th><Th className="text-right">Recebido</Th><Th className="text-right">Taxas</Th><Th className="text-right">Líquido</Th></tr></thead>
                    <tbody>{q.data.by_method.map((m) => (
                      <tr key={m.method}><Td>{paymentMethodLabel[m.method]}</Td><Td className="tabular text-right">{m.count}</Td><Td className="tabular text-right">{money(m.received)}</Td><Td className="tabular text-right">{money(m.fees)}</Td><Td className="tabular text-right font-medium">{money(m.net)}</Td></tr>
                    ))}</tbody>
                  </Table>
                ) : <EmptyState title="Nenhum recebimento no período" />}
              </Card>
              <Card>
                <CardHeader title="Contas a receber" subtitle="Vendas ativas pendentes ou parciais (todas as datas)" />
                {q.data.receivables.length ? (
                  <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                    {q.data.receivables.map((r) => (
                      <li key={r.id}>
                        <Link to={`/vendas/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                          <div className="min-w-0"><p className="font-medium">#{r.sale_number} · {r.customer_name || 'Cliente não informado'}</p><p className="text-xs text-slate-500">{dateTime(r.created_at)} · {r.seller_name}</p></div>
                          <div className="text-right"><p className="tabular font-semibold text-amber-600">{money(r.pending)}</p><p className="tabular text-xs text-slate-500">de {money(r.total)}</p></div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState title="Nada a receber" />}
              </Card>
            </div>

            <Expenses from={period.from} to={period.to} byCategory={q.data.expenses_by_category} />
          </div>
        )
      })()}
    </>
  )
}

function Expenses({ from, to, byCategory }: { from: string; to: string; byCategory: { category: string; amount: number }[] }) {
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)
  const [voiding, setVoiding] = useState<Expense | null>(null)
  const q = useQuery({
    queryKey: ['finance', 'expenses', from, to],
    queryFn: async () => {
      const { data, error } = await supabase.from('expenses').select('*, expense_categories(name)')
        .gte('expense_date', from).lte('expense_date', to).order('expense_date', { ascending: false })
      if (error) throw error
      return data as Expense[]
    },
  })
  return (
    <Card>
      <CardHeader title="Despesas operacionais" subtitle={byCategory.length ? byCategory.map((c) => `${c.category}: ${money(c.amount)}`).join(' · ') : 'Nenhuma despesa no período'}
        action={<Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" /> Lançar despesa</Button>} />
      {q.isLoading ? <FullPageSpinner /> : !q.data?.length ? <EmptyState title="Nenhuma despesa lançada no período" /> : (
        <Table>
          <thead><tr><Th>Data</Th><Th>Descrição</Th><Th>Categoria</Th><Th className="text-right">Valor</Th><Th>Status</Th><Th /></tr></thead>
          <tbody>
            {q.data.map((e) => (
              <tr key={e.id} className={e.voided_at ? 'text-slate-400' : ''}>
                <Td>{dateOnly(e.expense_date)}</Td>
                <Td><p className={e.voided_at ? 'line-through' : 'font-medium'}>{e.description}</p>{e.voided_at && <p className="text-xs">Anulada: {e.void_reason}</p>}</Td>
                <Td>{e.expense_categories?.name ?? '—'}</Td>
                <Td className="tabular text-right">{money(e.amount)}</Td>
                <Td>{e.voided_at ? <Badge tone="red">Anulada</Badge> : <Badge tone="green">Válida</Badge>}</Td>
                <Td className="whitespace-nowrap text-right">{!e.voided_at && <>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(e)}>Editar</Button>
                  <Button size="sm" variant="ghost" onClick={() => setVoiding(e)}><Ban className="size-4" /> Anular</Button>
                </>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {editing && <ExpenseModal expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {voiding && <VoidModal expense={voiding} onClose={() => setVoiding(null)} />}
    </Card>
  )
}

function ExpenseModal({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const qc = useQueryClient()
  const cats = useQuery({
    queryKey: ['expense_categories'],
    queryFn: async () => {
      const { data, error } = await supabase.from('expense_categories').select('*').order('name')
      if (error) throw error
      return data as { id: string; name: string; active: boolean }[]
    },
  })
  const [f, setF] = useState({
    description: expense?.description ?? '', amount: expense ? String(expense.amount).replace('.', ',') : '',
    date: expense?.expense_date ?? isoDate(new Date()), category: expense?.category_id ?? '', notes: expense?.notes ?? '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('')
    const amount = parseMoney(f.amount)
    if (!Number.isFinite(amount) || amount <= 0) return setError('Valor inválido.')
    setBusy(true)
    try {
      await rpc('expense_save', { p_id: expense?.id ?? null, p_category_id: f.category || null, p_description: f.description, p_amount: amount, p_expense_date: f.date, p_notes: f.notes || null })
      toast.success('Despesa salva'); await qc.invalidateQueries({ queryKey: ['finance'] }); await qc.invalidateQueries({ queryKey: ['dashboard'] }); onClose()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={expense ? 'Editar despesa' : 'Lançar despesa'}>
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox error={error} />}
        <Field label="Descrição"><Input required value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Valor (R$)"><Input required inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Data"><Input type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        </div>
        <Field label="Categoria" hint={cats.data?.length ? undefined : 'Cadastre categorias em Configurações.'}>
          <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            <option value="">Sem categoria</option>
            {cats.data?.filter((c) => c.active || c.id === f.category).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Observações"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={busy}>Salvar</Button></div>
      </form>
    </Modal>
  )
}

function VoidModal({ expense, onClose }: { expense: Expense; onClose: () => void }) {
  const qc = useQueryClient()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true)
    try { await rpc('expense_void', { p_id: expense.id, p_reason: reason }); toast.success('Despesa anulada'); await qc.invalidateQueries({ queryKey: ['finance'] }); onClose() }
    catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Anular despesa" description={`${expense.description} · ${money(expense.amount)}. O registro permanece no histórico.`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Justificativa"><Textarea required value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Voltar</Button><Button type="submit" variant="danger" loading={busy}>Anular</Button></div>
      </form>
    </Modal>
  )
}
