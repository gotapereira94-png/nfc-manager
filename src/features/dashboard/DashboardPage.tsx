import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Banknote, Boxes, CalendarDays, CalendarRange, Clock, HandCoins, PackageCheck, Receipt, Tags, TrendingUp, Wallet, Warehouse } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { rpc } from '@/lib/api'
import type { DashboardSummary } from '@/lib/types'
import { dateTime, int, isoDate, money } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { HorizontalBars, MonthlyRevenueChart, ShareDonut } from '@/components/LazyCharts'
import { Card, CardHeader, EmptyState, ErrorBox, FullPageSpinner, PageHeader, PaymentStatusBadge, SaleStatusBadge, StatCard, Table, Td, Th } from '@/components/ui'
import { PeriodPicker, usePeriod } from '@/components/PeriodPicker'

export function DashboardPage() {
  const { profile } = useAuth()
  const period = usePeriod('month')
  const [showTable, setShowTable] = useState(false)
  const q = useQuery({
    queryKey: ['dashboard', period.from, period.to],
    queryFn: () => rpc<DashboardSummary>('dashboard_summary', { p_from: period.from, p_to: period.to }),
    refetchInterval: 60_000,
  })

  // Gráfico mensal: sempre os últimos 12 meses, independente do período escolhido
  const monthsFrom = useMemo(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11); return isoDate(d) }, [])
  const monthsTo = useMemo(() => isoDate(new Date()), [])
  const year = useQuery({
    queryKey: ['dashboard', 'monthly', monthsFrom, monthsTo],
    queryFn: () => rpc<DashboardSummary>('dashboard_summary', { p_from: monthsFrom, p_to: monthsTo }),
    refetchInterval: 300_000,
  })
  const monthly = useMemo(() => {
    const m = new Map<string, { month: string; revenue: number; gross_profit: number; sales_count: number }>()
    const start = new Date(monthsFrom + 'T12:00:00')
    for (let i = 0; i < 12; i++) {
      const d = new Date(start); d.setMonth(start.getMonth() + i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      m.set(key, { month: key, revenue: 0, gross_profit: 0, sales_count: 0 })
    }
    for (const x of year.data?.daily ?? []) {
      const row = m.get(x.date.slice(0, 7))
      if (!row) continue
      row.revenue += Number(x.revenue); row.gross_profit += Number(x.gross_profit ?? 0); row.sales_count += Number(x.sales_count)
    }
    return [...m.values()]
  }, [year.data, monthsFrom])

  // Rosca: quanto do estoque está no escritório e com cada pessoa
  const stockShare = useQuery({
    queryKey: ['seller_stock'],
    queryFn: () => rpc<{ seller_id: string; seller_name: string; em_maos: number }[]>('seller_stock_balances'),
  })
  const share = useMemo(() => {
    const byPerson = new Map<string, { name: string; value: number }>()
    for (const r of stockShare.data ?? []) {
      const cur = byPerson.get(r.seller_id) ?? { name: r.seller_name, value: 0 }
      cur.value += Math.max(Number(r.em_maos), 0)
      byPerson.set(r.seller_id, cur)
    }
    const people = [...byPerson.values()].sort((a, b) => b.value - a.value)
    const withPeople = people.reduce((t, p) => t + p.value, 0)
    const office = Math.max(Number(q.data?.stock.units ?? 0) - withPeople, 0)
    return [{ name: 'Escritório', value: office, color: '#94a3b8' }, ...people]
  }, [stockShare.data, q.data])

  return (
    <>
      <PageHeader title={`Olá, ${profile?.full_name?.split(' ')[0] ?? ''}`} subtitle="Visão geral da operação, atualizada automaticamente a cada venda e movimentação." actions={<PeriodPicker {...period} />} />
      {q.isLoading ? <FullPageSpinner /> : q.error ? <ErrorBox error={errorMessage(q.error)} /> : q.data && (() => {
        const d = q.data
        const p = d.period
        return (
          <div className="space-y-4">
            <SectionTitle>Resultado do período</SectionTitle>
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard label="Faturamento" icon={<TrendingUp />} accent="blue" value={money(p.revenue)} hint={`${int(p.sales_count)} vendas · ${int(p.units_sold)} un.`} tone="brand" />
              <StatCard label="Lucro bruto" icon={<HandCoins />} accent="green" value={money(p.gross_profit)} hint={`CPV ${money(p.cogs)}`} tone="positive" />
              <StatCard label="Lucro líquido est." icon={<Wallet />} accent="green" value={money(p.net_profit)} hint={`Taxas ${money(p.fees)} · despesas ${money(p.expenses)}`} tone={(p.net_profit ?? 0) < 0 ? 'negative' : 'positive'} />
              <StatCard label="Recebido no período" icon={<Banknote />} accent="navy" value={money(p.received)} hint="Somente pagamentos confirmados" />
              <StatCard label="A receber (total)" icon={<Clock />} accent="yellow" value={money(d.pending_total)} hint="Vendas pendentes/parciais" tone={d.pending_total > 0 ? 'warning' : 'default'} />
            </section>

            <SectionTitle>Vendas</SectionTitle>
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Vendas hoje" icon={<Receipt />} accent="blue" value={money(d.today.revenue)} hint={`${int(d.today.sales_count)} venda(s)`} />
              <StatCard label="Vendas na semana" icon={<CalendarRange />} accent="blue" value={money(d.week.revenue)} hint={`${int(d.week.sales_count)} venda(s)`} />
              <StatCard label="Vendas no mês" icon={<CalendarDays />} accent="blue" value={money(d.month.revenue)} hint={`${int(d.month.sales_count)} venda(s)`} />
              <StatCard label="Ticket médio" icon={<Tags />} accent="navy" value={money(p.avg_ticket)} hint="No período selecionado" />
            </section>

            <SectionTitle>Estoque</SectionTitle>
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Produtos em estoque" icon={<Boxes />} accent="navy" value={`${int(d.stock.units)} un.`} hint={`${d.stock.active_products} modelos ativos`} />
              <StatCard label="Estoque pelo custo" icon={<Warehouse />} accent="navy" value={money(d.stock.cost_value)} hint={d.stock.products_without_cost ? `${d.stock.products_without_cost} sem custo definido` : undefined} />
              <StatCard label="Valor potencial de venda" icon={<PackageCheck />} accent="green" value={money(d.stock.potential_value)} />
              <StatCard label="Alertas de estoque" icon={<AlertTriangle />} accent="red" value={int(d.low_stock.length)} hint="Modelos no mínimo ou abaixo" tone={d.low_stock.length ? 'warning' : 'default'} />
            </section>

            <Card>
              <CardHeader title="Faturamento e lucro bruto por mês" subtitle="Últimos 12 meses · vendas ativas, em R$"
                action={<button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setShowTable((s) => !s)}>{showTable ? 'Ver gráfico' : 'Ver tabela'}</button>} />
              <div className="p-4">
                {year.isLoading ? <FullPageSpinner /> : showTable ? (
                  <Table className="max-h-64 overflow-y-auto">
                    <thead><tr><Th>Mês</Th><Th className="text-right">Vendas</Th><Th className="text-right">Faturamento</Th><Th className="text-right">Lucro bruto</Th></tr></thead>
                    <tbody>{monthly.map((x) => <tr key={x.month}><Td>{x.month.split('-').reverse().join('/')}</Td><Td className="tabular text-right">{x.sales_count}</Td><Td className="tabular text-right">{money(x.revenue)}</Td><Td className="tabular text-right">{money(x.gross_profit)}</Td></tr>)}</tbody>
                  </Table>
                ) : <MonthlyRevenueChart data={monthly} />}
              </div>
            </Card>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader title="Onde está o estoque" subtitle="Escritório e cada pessoa, em % das unidades" action={<Link to="/estoque-vendedores" className="text-xs font-medium text-brand-700 hover:underline">Estoque por vendedor</Link>} />
                <div className="p-4">
                  {stockShare.isLoading ? <FullPageSpinner /> : share.some((x) => x.value > 0) ? <ShareDonut data={share} /> : <EmptyState title="Sem estoque" />}
                </div>
              </Card>
              <Card>
                <CardHeader title="Melhores vendedores" subtitle="Faturamento no período" action={<Link to="/ranking" className="text-xs font-medium text-brand-700 hover:underline">Ver ranking</Link>} />
                <div className="p-4">
                  {d.top_sellers.length ? <HorizontalBars data={d.top_sellers.map((s) => ({ name: s.name, value: s.revenue }))} /> : <EmptyState title="Sem vendas no período" />}
                </div>
              </Card>
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              <Card>
                <CardHeader title="Produtos mais vendidos" subtitle="Unidades no período" />
                {d.top_products.length ? (
                  <ul className="divide-y divide-slate-100">
                    {d.top_products.map((t, i) => (
                      <li key={t.product_id} className="flex items-center gap-3 px-5 py-3 text-sm">
                        <span className="flex size-6 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{i + 1}</span>
                        <div className="min-w-0 flex-1"><p className="truncate font-medium">{t.name}</p><p className="text-xs text-slate-500">{t.model}</p></div>
                        <div className="text-right"><p className="tabular font-semibold">{int(t.units)} un.</p><p className="tabular text-xs text-slate-500">{money(t.revenue)}</p></div>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState title="Sem vendas no período" />}
              </Card>
              <Card>
                <CardHeader title="Alertas de estoque baixo" action={<Link to="/estoque" className="text-xs font-medium text-brand-700 hover:underline">Estoque</Link>} />
                {d.low_stock.length ? (
                  <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                    {d.low_stock.map((s) => (
                      <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                        <AlertTriangle className={`size-4 shrink-0 ${s.stock_qty === 0 ? 'text-rose-600' : 'text-amber-500'}`} />
                        <div className="min-w-0 flex-1"><p className="truncate font-medium">{s.name}</p><p className="text-xs text-slate-500">{s.model || s.sku}</p></div>
                        <p className="tabular text-right"><span className="font-semibold">{s.stock_qty}</span><span className="text-xs text-slate-400"> / mín {s.min_stock}</span></p>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState title="Nenhum alerta" description="Todos os modelos estão acima do estoque mínimo." />}
              </Card>
              <Card>
                <CardHeader title="Vendas recentes" action={<Link to="/vendas" className="text-xs font-medium text-brand-700 hover:underline">Todas</Link>} />
                {d.recent_sales.length ? (
                  <ul className="divide-y divide-slate-100">
                    {d.recent_sales.map((s) => (
                      <li key={s.id}>
                        <Link to={`/vendas/${s.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                          <div className="min-w-0"><p className="font-medium">#{s.sale_number} · {s.seller_name}</p><p className="text-xs text-slate-500">{dateTime(s.created_at)}</p></div>
                          <div className="text-right"><p className="tabular font-semibold">{money(s.total)}</p>{s.status === 'cancelada' ? <SaleStatusBadge status={s.status} /> : <PaymentStatusBadge status={s.payment_status} />}</div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState title="Nenhuma venda registrada ainda" />}
              </Card>
            </div>
          </div>
        )
      })()}
    </>
  )
}


function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="pt-2 text-sm font-bold text-navy first:pt-0">{children}</h2>
}
