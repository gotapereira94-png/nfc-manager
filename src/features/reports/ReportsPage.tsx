import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, FileSpreadsheet } from 'lucide-react'
import { rpc, useProducts, useProfiles } from '@/lib/api'
import { PAYMENT_METHODS } from '@/lib/types'
import { channelLabel, dateTime, int, money, paymentMethodLabel, paymentStatusLabel } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { exportCsv, exportXlsx, type ExportColumn } from '@/lib/export'
import { PeriodPicker, usePeriod } from '@/components/PeriodPicker'
import { Button, Card, EmptyState, ErrorBox, FullPageSpinner, Input, PageHeader, PaymentStatusBadge, Select, StatCard, Table, Td, Th } from '@/components/ui'

interface ReportRow {
  sale_id: string; sale_number: number; created_at: string; seller_name: string; customer_name: string | null
  channel: string; payment_method: string; payment_status: string; sale_status: string
  product_name: string; product_model: string; product_sku: string; category_name: string | null
  quantity: number; unit_price: number; discount: number; line_total: number; line_cost: number | null; gross_profit: number | null
}

const columns: ExportColumn<ReportRow>[] = [
  { header: 'Venda', value: (r) => r.sale_number },
  { header: 'Data/hora', value: (r) => dateTime(r.created_at) },
  { header: 'Vendedor', value: (r) => r.seller_name },
  { header: 'Cliente', value: (r) => r.customer_name },
  { header: 'Canal', value: (r) => channelLabel[r.channel] },
  { header: 'Forma de pagamento', value: (r) => paymentMethodLabel[r.payment_method] },
  { header: 'Status pagamento', value: (r) => paymentStatusLabel[r.payment_status] },
  { header: 'Status venda', value: (r) => r.sale_status },
  { header: 'Categoria', value: (r) => r.category_name },
  { header: 'Produto', value: (r) => r.product_name },
  { header: 'Modelo', value: (r) => r.product_model },
  { header: 'SKU', value: (r) => r.product_sku },
  { header: 'Quantidade', value: (r) => r.quantity, numeric: true },
  { header: 'Preço unitário', value: (r) => Number(r.unit_price), numeric: true },
  { header: 'Desconto', value: (r) => Number(r.discount), numeric: true },
  { header: 'Total', value: (r) => Number(r.line_total), numeric: true },
  { header: 'Custo', value: (r) => r.line_cost, numeric: true },
  { header: 'Lucro bruto', value: (r) => r.gross_profit, numeric: true },
]

export function ReportsPage() {
  const period = usePeriod('month')
  const products = useProducts({ includeInactive: true })
  const profiles = useProfiles()
  const [f, setF] = useState({ product: '', model: '', seller: '', method: '', channel: '', payStatus: '', cancelled: false })

  const q = useQuery({
    queryKey: ['report', period.from, period.to, f],
    queryFn: () => rpc<ReportRow[]>('sales_report', {
      p_from: period.from, p_to: period.to, p_product_id: f.product || null, p_model: f.model.trim() || null,
      p_seller_id: f.seller || null, p_payment_method: f.method || null, p_channel: f.channel || null,
      p_payment_status: f.payStatus || null, p_include_cancelled: f.cancelled,
    }),
  })
  const rows = q.data ?? []
  const totals = useMemo(() => {
    const active = rows.filter((r) => r.sale_status === 'ativa')
    return {
      sales: new Set(active.map((r) => r.sale_id)).size,
      units: active.reduce((s, r) => s + r.quantity, 0),
      revenue: active.reduce((s, r) => s + Number(r.line_total), 0),
      cost: active.reduce((s, r) => s + Number(r.line_cost ?? 0), 0),
    }
  }, [rows])

  const name = `relatorio_vendas_${period.from}_${period.to}`
  return (
    <>
      <PageHeader title="Relatórios de vendas" subtitle="Vendas por item com filtros. Exporte para Excel ou CSV."
        actions={<>
          <Button variant="outline" disabled={!rows.length} onClick={() => exportCsv(rows, columns, name)}><Download className="size-4" /> CSV</Button>
          <Button disabled={!rows.length} onClick={() => void exportXlsx(rows, columns, name, 'Vendas')}><FileSpreadsheet className="size-4" /> Excel</Button>
        </>} />
      <Card className="mb-5 space-y-3 p-4">
        <PeriodPicker {...period} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })}>
            <option value="">Todos os produtos</option>
            {products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}{p.model && ` · ${p.model}`}</option>)}
          </Select>
          <Input placeholder="Modelo contém…" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} />
          <Select value={f.seller} onChange={(e) => setF({ ...f, seller: e.target.value })}>
            <option value="">Todos os vendedores</option>
            {profiles.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
          <Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
            <option value="">Todas as formas de pagamento</option>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{paymentMethodLabel[m]}</option>)}
          </Select>
          <Select value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
            <option value="">Todos os canais</option><option value="presencial">Presencial</option><option value="online">Online</option>
          </Select>
          <Select value={f.payStatus} onChange={(e) => setF({ ...f, payStatus: e.target.value })}>
            <option value="">Todos os status de pagamento</option>
            {Object.entries(paymentStatusLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" className="size-4 accent-brand-700" checked={f.cancelled} onChange={(e) => setF({ ...f, cancelled: e.target.checked })} />
            Incluir vendas canceladas
          </label>
        </div>
      </Card>
      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Vendas" value={int(totals.sales)} />
        <StatCard label="Unidades" value={int(totals.units)} />
        <StatCard label="Faturamento" value={money(totals.revenue)} tone="brand" />
        <StatCard label="Lucro bruto" value={money(totals.revenue - totals.cost)} tone="positive" />
      </section>
      <Card>
        {q.isLoading ? <FullPageSpinner /> : q.error ? <div className="p-4"><ErrorBox error={errorMessage(q.error)} /></div> : !rows.length ? <EmptyState title="Nenhum resultado para os filtros" /> : (
          <Table className="max-h-[36rem] overflow-y-auto">
            <thead className="sticky top-0"><tr><Th>#</Th><Th>Data</Th><Th>Vendedor</Th><Th>Produto</Th><Th className="text-right">Qtd.</Th><Th className="text-right">Total</Th><Th className="text-right">Custo</Th><Th className="text-right">Lucro</Th><Th>Forma</Th><Th>Canal</Th><Th>Pagamento</Th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.sale_id}-${i}`} className={r.sale_status === 'cancelada' ? 'text-slate-400 line-through' : ''}>
                  <Td>#{r.sale_number}</Td>
                  <Td className="whitespace-nowrap">{dateTime(r.created_at)}</Td>
                  <Td>{r.seller_name}</Td>
                  <Td><p>{r.product_name}</p><p className="text-xs text-slate-500">{r.product_model}</p></Td>
                  <Td className="tabular text-right">{r.quantity}</Td>
                  <Td className="tabular text-right">{money(r.line_total)}</Td>
                  <Td className="tabular text-right">{money(r.line_cost)}</Td>
                  <Td className="tabular text-right">{money(r.gross_profit)}</Td>
                  <Td>{paymentMethodLabel[r.payment_method]}</Td>
                  <Td>{channelLabel[r.channel]}</Td>
                  <Td><PaymentStatusBadge status={r.payment_status} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}
