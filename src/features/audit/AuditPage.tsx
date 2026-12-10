import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useProfiles } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { dateTime, isoDate } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { Badge, Card, EmptyState, ErrorBox, FullPageSpinner, Input, Modal, PageHeader, Select, Table, Td, Th } from '@/components/ui'

interface AuditRow { id: number; table_name: string; record_id: string | null; action: string; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; actor_id: string | null; created_at: string }

const tableLabel: Record<string, string> = {
  sales: 'Vendas', payments: 'Pagamentos', products: 'Produtos', product_costs: 'Custos', profiles: 'Usuários',
  categories: 'Categorias', payment_method_fees: 'Taxas', inventory_counts: 'Inventário', expenses: 'Despesas',
}
const actionLabel: Record<string, string> = { insert: 'Criação', update: 'Alteração', delete: 'Exclusão' }
const IGNORED = new Set(['updated_at', 'created_at'])

function changedFields(row: AuditRow) {
  if (row.action !== 'update' || !row.old_data || !row.new_data) return []
  return Object.keys(row.new_data).filter((k) => !IGNORED.has(k) && JSON.stringify(row.old_data![k]) !== JSON.stringify(row.new_data![k]))
}

export function AuditPage() {
  const profiles = useProfiles()
  const [table, setTable] = useState('')
  const [actor, setActor] = useState('')
  const [from, setFrom] = useState(isoDate(new Date(Date.now() - 7 * 864e5)))
  const [to, setTo] = useState(isoDate(new Date()))
  const [detail, setDetail] = useState<AuditRow | null>(null)
  const names = new Map(profiles.data?.map((p) => [p.id, p.full_name]))

  const q = useQuery({
    queryKey: ['audit', table, actor, from, to],
    queryFn: async () => {
      let query = supabase.from('audit_log').select('*')
        .gte('created_at', new Date(`${from}T00:00:00`).toISOString())
        .lt('created_at', new Date(new Date(`${to}T00:00:00`).getTime() + 864e5).toISOString())
        .order('created_at', { ascending: false }).limit(1000)
      if (table) query = query.eq('table_name', table)
      if (actor) query = query.eq('actor_id', actor)
      const { data, error } = await query
      if (error) throw error
      return data as AuditRow[]
    },
  })

  return (
    <>
      <PageHeader title="Auditoria" subtitle="Histórico imutável de alterações importantes: quem fez, quando e o que mudou." />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={table} onChange={(e) => setTable(e.target.value)}>
            <option value="">Todas as áreas</option>
            {Object.entries(tableLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={actor} onChange={(e) => setActor(e.target.value)}>
            <option value="">Todos os usuários</option>
            {profiles.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {q.isLoading ? <FullPageSpinner /> : q.error ? <div className="p-4"><ErrorBox error={errorMessage(q.error)} /></div> : !q.data?.length ? <EmptyState title="Nenhum registro no período" /> : (
          <Table>
            <thead><tr><Th>Data/hora</Th><Th>Área</Th><Th>Ação</Th><Th>Usuário</Th><Th>Campos alterados</Th><Th /></tr></thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap">{dateTime(r.created_at)}</Td>
                  <Td>{tableLabel[r.table_name] ?? r.table_name}</Td>
                  <Td><Badge tone={r.action === 'insert' ? 'green' : r.action === 'delete' ? 'red' : 'blue'}>{actionLabel[r.action] ?? r.action}</Badge></Td>
                  <Td>{r.actor_id ? names.get(r.actor_id) ?? r.actor_id.slice(0, 8) : 'Sistema'}</Td>
                  <Td className="max-w-sm whitespace-normal text-xs text-slate-600">{changedFields(r).join(', ') || '—'}</Td>
                  <Td><button className="text-sm text-brand-700 hover:underline" onClick={() => setDetail(r)}>Detalhes</button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {detail && (
        <Modal open onOpenChange={(o) => !o && setDetail(null)} wide title={`${tableLabel[detail.table_name] ?? detail.table_name} · ${actionLabel[detail.action] ?? detail.action}`} description={dateTime(detail.created_at)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><p className="mb-1 text-xs font-semibold text-slate-500">Antes</p><pre className="max-h-96 overflow-auto rounded-lg bg-slate-50 p-3 text-xs">{detail.old_data ? JSON.stringify(detail.old_data, null, 2) : '—'}</pre></div>
            <div><p className="mb-1 text-xs font-semibold text-slate-500">Depois</p><pre className="max-h-96 overflow-auto rounded-lg bg-slate-50 p-3 text-xs">{detail.new_data ? JSON.stringify(detail.new_data, null, 2) : '—'}</pre></div>
          </div>
        </Modal>
      )}
    </>
  )
}
