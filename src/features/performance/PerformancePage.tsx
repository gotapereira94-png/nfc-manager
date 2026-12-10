import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { rpc, SALE_COLUMNS } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { Sale, SellerSummary } from '@/lib/types'
import { dateTime, int, money, paymentMethodLabel } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { DailyRevenueChart } from '@/components/LazyCharts'
import { PeriodPicker, usePeriod } from '@/components/PeriodPicker'
import { Card, CardHeader, EmptyState, ErrorBox, FullPageSpinner, PageHeader, PaymentStatusBadge, SaleStatusBadge, StatCard, Table, Td, Th } from '@/components/ui'

/** "Meu desempenho" (vendedor) e painel individual de um vendedor (admin, rota /vendedores/:id) */
export function PerformancePage() {
  const { id } = useParams()
  const { isAdmin, profile } = useAuth()
  const sellerId = id ?? profile!.id
  const period = usePeriod('month')

  const q = useQuery({
    queryKey: ['seller_summary', sellerId, period.from, period.to],
    queryFn: () => rpc<SellerSummary>('seller_summary', { p_seller_id: sellerId, p_from: period.from, p_to: period.to }),
  })

  const sales = useQuery({
    queryKey: ['sales', 'seller', sellerId, period.from, period.to],
    queryFn: async () => {
      const { data, error } = await supabase.from('sales').select(SALE_COLUMNS).eq('seller_id', sellerId)
        .gte('created_at', new Date(`${period.from}T00:00:00`).toISOString())
        .lt('created_at', new Date(new Date(`${period.to}T00:00:00`).getTime() + 864e5).toISOString())
        .order('created_at', { ascending: false }).limit(500)
      if (error) throw error
      return data as unknown as Sale[]
    },
  })

  const own = !id
  return (
    <>
      {!own && <Link to="/vendedores" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="size-4" /> Vendedores</Link>}
      <PageHeader
        title={own ? `Olá, ${profile?.full_name?.split(' ')[0] ?? ''}` : q.data?.seller_name ?? 'Vendedor'}
        subtitle={own ? 'Seu desempenho de vendas' : 'Desempenho individual e histórico de vendas'}
        actions={<PeriodPicker {...period} />}
      />
      {q.isLoading ? <FullPageSpinner /> : q.error ? <ErrorBox error={errorMessage(q.error)} /> : q.data && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Hoje" value={money(q.data.today.revenue)} hint={`${int(q.data.today.sales_count)} venda(s)`} />
            <StatCard label="Semana" value={money(q.data.week.revenue)} hint={`${int(q.data.week.sales_count)} venda(s)`} />
            <StatCard label="Mês" value={money(q.data.month.revenue)} hint={`${int(q.data.month.sales_count)} venda(s)`} />
            <StatCard label="Ticket médio (período)" value={money(q.data.period.avg_ticket)} />
          </section>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Faturamento (período)" value={money(q.data.period.revenue)} tone="brand" />
            <StatCard label="Vendas (período)" value={int(q.data.period.sales_count)} hint={`${int(q.data.period.units_sold)} unidades`} />
            <StatCard label="Recebido (período)" value={money(q.data.period.received)} />
            {isAdmin
              ? <StatCard label="Lucro bruto gerado" value={money(q.data.period.gross_profit)} tone="positive" />
              : <StatCard label="A receber das vendas" value={money(q.data.period.pending_of_period_sales)} tone={q.data.period.pending_of_period_sales > 0 ? 'warning' : 'default'} />}
          </section>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title={isAdmin ? 'Faturamento e lucro bruto por dia' : 'Faturamento por dia'} subtitle="Em R$" />
              <div className="p-4"><DailyRevenueChart data={q.data.daily} showProfit={isAdmin} /></div>
            </Card>
            <Card>
              <CardHeader title="Produtos mais vendidos" />
              {q.data.top_products.length ? (
                <ul className="divide-y divide-slate-100">
                  {q.data.top_products.map((t, i) => (
                    <li key={i} className="flex items-center justify-between px-5 py-3 text-sm">
                      <div className="min-w-0"><p className="truncate font-medium">{t.name}</p><p className="text-xs text-slate-500">{t.model}</p></div>
                      <div className="text-right"><p className="tabular font-semibold">{int(t.units)} un.</p><p className="tabular text-xs text-slate-500">{money(t.revenue)}</p></div>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState art="sales" title="Sem vendas no período" />}
            </Card>
          </div>

          <Card>
            <CardHeader title="Histórico de vendas" subtitle="No período selecionado" />
            {sales.isLoading ? <FullPageSpinner /> : !sales.data?.length ? <EmptyState art="sales" title="Nenhuma venda no período" /> : (
              <Table>
                <thead><tr><Th>#</Th><Th>Data/hora</Th><Th>Cliente</Th><Th>Forma</Th><Th className="text-right">Total</Th><Th>Pagamento</Th><Th>Status</Th></tr></thead>
                <tbody>
                  {sales.data.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <Td><Link className="font-medium text-brand-700 hover:underline" to={`/vendas/${s.id}`}>#{s.sale_number}</Link></Td>
                      <Td className="whitespace-nowrap">{dateTime(s.created_at)}</Td>
                      <Td>{s.customer_name || '—'}</Td>
                      <Td>{paymentMethodLabel[s.payment_method]}</Td>
                      <Td className="tabular text-right">{money(s.total)}</Td>
                      <Td><PaymentStatusBadge status={s.payment_status} /></Td>
                      <Td><SaleStatusBadge status={s.status} /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      )}
    </>
  )
}
