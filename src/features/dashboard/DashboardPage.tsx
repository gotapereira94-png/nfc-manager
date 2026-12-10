import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Banknote, Boxes, CalendarDays, CalendarRange, Clock, HandCoins, PackageCheck, Receipt, Tags, TrendingUp, Wallet, Warehouse } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { rpc } from '@/lib/api'
import type { DashboardSummary } from '@/lib/types'
import { int, isoDate, money } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { HorizontalBars, MonthlyRevenueChart, ShareDonut } from '@/components/LazyCharts'
import { Card, CardHeader, EmptyState, ErrorBox, FullPageSpinner, PageHeader, StatCard, Table, Td, Th } from '@/components/ui'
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
    // O estoque do escritório fica com o administrador logado (somado ao que já está com ele)
    const mine = byPerson.get(profile?.id ?? '')?.value ?? 0
    byPerson.delete(profile?.id ?? '')
    const people = [...byPerson.values()].sort((a, b) => b.value - a.value)
    const withPeople = people.reduce((t, p) => t + p.value, 0)
    const office = Math.max(Number(q.data?.stock.units ?? 0) - withPeople - mine, 0)
    return [{ name: profile?.full_name || 'Escritório', value: office + mine, color: '#94a3b8' }, ...people]
  }, [stockShare.data, q.data, profile])

  return (
    <>
      <PageHeader eyebrow={todayLabel()} title={`${greeting()}, ${profile?.full_name?.split(' ')[0] ?? ''}`} subtitle="Como a operação está e o que mudou desde a última venda." actions={<PeriodPicker {...period} />} />
      {q.isLoading ? <FullPageSpinner /> : q.error ? <ErrorBox error={errorMessage(q.error)} /> : q.data && (() => {
        const d = q.data
        const p = d.period
        return (
          <div className="space-y-4">
            <SectionTitle>Resultado do período</SectionTitle>
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard solid label="Faturamento" icon={<TrendingUp />} accent="blue" value={money(p.revenue)} hint={`${int(p.sales_count)} vendas · ${int(p.units_sold)} un.`} tone="brand" />
              <StatCard solid label="Lucro bruto" icon={<HandCoins />} accent="navy" value={money(p.gross_profit)} hint={`CPV ${money(p.cogs)}`} tone="positive" />
              <StatCard solid label="Lucro líquido est." icon={<Wallet />} accent={(p.net_profit ?? 0) < 0 ? 'red' : 'green'} value={money(p.net_profit)} hint={`Taxas ${money(p.fees)} · despesas ${money(p.expenses)}`} tone={(p.net_profit ?? 0) < 0 ? 'negative' : 'positive'} />
              <StatCard solid label="Recebido no período" icon={<Banknote />} accent="yellow" value={money(p.received)} hint="Somente pagamentos confirmados" />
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
                action={<button className="whitespace-nowrap rounded-full border border-line px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-navy" onClick={() => setShowTable((s) => !s)}>{showTable ? 'Ver gráfico' : 'Ver tabela'}</button>} />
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
                <CardHeader title="Onde está o estoque" subtitle="Com cada pessoa, em % das unidades" action={<Link to="/estoque-vendedores" className="whitespace-nowrap rounded-full border border-line px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-navy">Estoque por vendedor</Link>} />
                <div className="p-4">
                  {stockShare.isLoading ? <FullPageSpinner /> : share.some((x) => x.value > 0) ? <ShareDonut data={share} /> : <EmptyState art="stock" title="Sem estoque" />}
                </div>
              </Card>
              <Card>
                <CardHeader title="Melhores vendedores" subtitle="Faturamento no período" action={<Link to="/ranking" className="whitespace-nowrap rounded-full border border-line px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-navy">Ver ranking</Link>} />
                <div className="p-4">
                  {d.top_sellers.length ? <HorizontalBars data={d.top_sellers.map((s) => ({ name: s.name, value: s.revenue }))} /> : <EmptyState art="sales" title="Sem vendas no período" />}
                </div>
              </Card>
            </div>
          </div>
        )
      })()}
    </>
  )
}


function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="pt-4 text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500 first:pt-0">{children}</h2>
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}
function todayLabel() {
  return new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
}
