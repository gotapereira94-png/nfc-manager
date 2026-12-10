import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { rpc } from '@/lib/api'
import type { SellerRankingRow } from '@/lib/types'
import { int, money } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { exportCsv } from '@/lib/export'
import { HorizontalBars } from '@/components/LazyCharts'
import { PeriodPicker, usePeriod } from '@/components/PeriodPicker'
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, FullPageSpinner, PageHeader, Table, Td, Th } from '@/components/ui'

export function RankingPage() {
  const period = usePeriod('month')
  const q = useQuery({
    queryKey: ['ranking', period.from, period.to],
    queryFn: () => rpc<SellerRankingRow[]>('seller_ranking', { p_from: period.from, p_to: period.to }),
  })
  const rows = q.data ?? []
  const totalRevenue = rows.reduce((s, r) => s + Number(r.revenue), 0)

  function onExport() {
    exportCsv(rows, [
      { header: 'Posição', value: (r) => rows.indexOf(r) + 1 },
      { header: 'Vendedor', value: (r) => r.seller_name },
      { header: 'Vendas', value: (r) => r.sales_count },
      { header: 'Unidades', value: (r) => r.units_sold },
      { header: 'Faturamento', value: (r) => Number(r.revenue) },
      { header: 'Ticket médio', value: (r) => Number(r.avg_ticket) },
      { header: 'Lucro bruto', value: (r) => Number(r.gross_profit) },
      { header: 'Recebido', value: (r) => Number(r.received) },
    ], `ranking_${period.from}_${period.to}`)
  }

  return (
    <>
      <PageHeader title="Desempenho dos vendedores" subtitle="Ranking e comparação por faturamento no período."
        actions={<><PeriodPicker {...period} /><Button variant="outline" onClick={onExport} disabled={!rows.length}><Download className="size-4" /> CSV</Button></>} />
      {q.isLoading ? <FullPageSpinner /> : q.error ? <ErrorBox error={errorMessage(q.error)} /> : !rows.length ? (
        <Card><EmptyState title="Nenhum vendedor cadastrado" description="Cadastre vendedores em Vendedores." /></Card>
      ) : (
        <div className="space-y-5">
          <Card>
            <CardHeader title="Faturamento por vendedor" subtitle="Vendas ativas no período, em R$" />
            <div className="p-4"><HorizontalBars data={rows.map((r) => ({ name: r.seller_name, value: r.revenue }))} /></div>
          </Card>
          <Card>
            <CardHeader title="Ranking" />
            <Table>
              <thead><tr><Th>#</Th><Th>Vendedor</Th><Th className="text-right">Vendas</Th><Th className="text-right">Unidades</Th><Th className="text-right">Faturamento</Th><Th className="text-right">Participação</Th><Th className="text-right">Ticket médio</Th><Th className="text-right">Lucro bruto</Th><Th className="text-right">Recebido</Th><Th /></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.seller_id}>
                    <Td className="font-semibold text-slate-500">{i + 1}º</Td>
                    <Td className="font-medium">{r.seller_name} {!r.active && <Badge tone="red">Inativo</Badge>}</Td>
                    <Td className="tabular text-right">{int(r.sales_count)}</Td>
                    <Td className="tabular text-right">{int(r.units_sold)}</Td>
                    <Td className="tabular text-right font-semibold">{money(r.revenue)}</Td>
                    <Td className="tabular text-right">{totalRevenue ? `${((Number(r.revenue) / totalRevenue) * 100).toFixed(1).replace('.', ',')}%` : '—'}</Td>
                    <Td className="tabular text-right">{money(r.avg_ticket)}</Td>
                    <Td className="tabular text-right text-emerald-700">{money(r.gross_profit)}</Td>
                    <Td className="tabular text-right">{money(r.received)}</Td>
                    <Td><Link to={`/vendedores/${r.seller_id}`} className="text-sm text-brand-700 hover:underline">Detalhes</Link></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
      )}
    </>
  )
}
