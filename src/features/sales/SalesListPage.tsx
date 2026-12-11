import { useState } from 'react'
import { ALL_FROM } from '@/components/PeriodPicker'
import { Link, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Download, Plus } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { SALE_COLUMNS, useProfiles } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { Sale } from '@/lib/types'
import { channelLabel, dateTime, isoDate, money, paymentMethodLabel, paymentStatusLabel } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { exportCsv } from '@/lib/export'
import { Button, Card, EmptyState, ErrorBox, FullPageSpinner, Input, PageHeader, PaymentStatusBadge, SaleStatusBadge, Select, Table, Td, Th } from '@/components/ui'

export function SalesListPage() {
  const { isAdmin } = useAuth()
  const navigate = useNavigate()
  const profiles = useProfiles(isAdmin)
  const today = new Date()
  const [from, setFrom] = useState(ALL_FROM)
  const [to, setTo] = useState(isoDate(today))
  const [seller, setSeller] = useState('')
  const [payStatus, setPayStatus] = useState('')
  const [status, setStatus] = useState('ativa')
  const [channel, setChannel] = useState('')

  const q = useQuery({
    queryKey: ['sales', from, to, seller, payStatus, status, channel],
    queryFn: async () => {
      let query = supabase.from('sales').select(SALE_COLUMNS)
        .gte('created_at', new Date(`${from}T00:00:00`).toISOString())
        .lt('created_at', new Date(new Date(`${to}T00:00:00`).getTime() + 864e5).toISOString())
        .order('created_at', { ascending: false }).limit(2000)
      if (seller) query = query.eq('seller_id', seller)
      if (payStatus) query = query.eq('payment_status', payStatus)
      if (status) query = query.eq('status', status)
      if (channel) query = query.eq('channel', channel)
      const { data, error } = await query
      if (error) throw error
      return data as unknown as Sale[]
    },
  })

  const active = (q.data ?? []).filter((s) => s.status === 'ativa')
  const total = active.reduce((s, x) => s + Number(x.total), 0)

  function onExport() {
    exportCsv(q.data ?? [], [
      { header: 'Venda', value: (s) => s.sale_number },
      { header: 'Data/hora', value: (s) => dateTime(s.created_at) },
      { header: 'Vendedor', value: (s) => s.seller?.full_name },
      { header: 'Cliente', value: (s) => s.customer_name },
      { header: 'Canal', value: (s) => channelLabel[s.channel] },
      { header: 'Forma de pagamento', value: (s) => paymentMethodLabel[s.payment_method] },
      { header: 'Subtotal', value: (s) => Number(s.subtotal) },
      { header: 'Desconto', value: (s) => Number(s.discount_total) },
      { header: 'Total', value: (s) => Number(s.total) },
      { header: 'Pagamento', value: (s) => paymentStatusLabel[s.payment_status] },
      { header: 'Status', value: (s) => s.status },
    ], `vendas_${from}_${to}`)
  }

  return (
    <>
      <PageHeader
        title={isAdmin ? 'Vendas' : 'Minhas vendas'}
        subtitle={q.data ? `${active.length} venda(s) ativa(s) no período · ${money(total)}` : undefined}
        actions={<>
          <Button variant="outline" onClick={onExport} disabled={!q.data?.length}><Download className="size-4" /> CSV</Button>
          <Link to="/vendas/nova"><Button><Plus className="size-4" /> Nova venda</Button></Link>
        </>}
      />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-3 lg:grid-cols-6">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
          {isAdmin && (
            <Select value={seller} onChange={(e) => setSeller(e.target.value)}>
              <option value="">Todos os vendedores</option>
              {profiles.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </Select>
          )}
          <Select value={payStatus} onChange={(e) => setPayStatus(e.target.value)}>
            <option value="">Pagamento: todos</option>
            {Object.entries(paymentStatusLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="">Canal: todos</option>
            <option value="presencial">Presencial</option><option value="online">Online</option>
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Status: todos</option>
            <option value="ativa">Ativas</option><option value="cancelada">Canceladas</option>
          </Select>
        </div>
        {q.isLoading ? <FullPageSpinner /> : q.error ? <div className="p-4"><ErrorBox error={errorMessage(q.error)} /></div> :
          !q.data?.length ? <EmptyState art="sales" title="Nenhuma venda no período" description="Quando alguém vender, aparece aqui na hora." /> : (
            <>
              {/* Lista compacta no celular */}
              <ul className="divide-y divide-slate-100 md:hidden">
                {q.data.map((s) => (
                  <li key={s.id}>
                    <Link to={`/vendas/${s.id}`} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-slate-50">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">#{s.sale_number} · {s.customer_name || 'Cliente não informado'}</p>
                        <p className="text-xs text-slate-500">{dateTime(s.created_at)}{isAdmin && ` · ${s.seller?.full_name}`}</p>
                      </div>
                      <div className="text-right">
                        <p className={`tabular text-sm font-semibold ${s.status === 'cancelada' ? 'text-slate-400 line-through' : ''}`}>{money(s.total)}</p>
                        {s.status === 'cancelada' ? <SaleStatusBadge status={s.status} /> : <PaymentStatusBadge status={s.payment_status} />}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
              <Table className="hidden md:block">
                <thead><tr><Th>#</Th><Th>Data/hora</Th>{isAdmin && <Th>Vendedor</Th>}<Th>Cliente</Th><Th>Canal</Th><Th>Forma</Th><Th className="text-right">Total</Th><Th>Pagamento</Th><Th>Status</Th></tr></thead>
                <tbody>
                  {q.data.map((s) => (
                    <tr key={s.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/vendas/${s.id}`)}>
                      <Td className="font-medium text-brand-700">#{s.sale_number}</Td>
                      <Td className="whitespace-nowrap text-slate-600">{dateTime(s.created_at)}</Td>
                      {isAdmin && <Td>{s.seller?.full_name}</Td>}
                      <Td>{s.customer_name || '—'}</Td>
                      <Td>{channelLabel[s.channel]}</Td>
                      <Td>{paymentMethodLabel[s.payment_method]}</Td>
                      <Td className={`tabular text-right font-medium ${s.status === 'cancelada' ? 'text-slate-400 line-through' : ''}`}>{money(s.total)}</Td>
                      <Td><PaymentStatusBadge status={s.payment_status} /></Td>
                      <Td><SaleStatusBadge status={s.status} /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </>
          )}
      </Card>
    </>
  )
}
