import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Save } from 'lucide-react'
import { toast } from 'sonner'
import { useCategories } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { Category } from '@/lib/types'
import { parseMoney, paymentMethodLabel } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { Button, Card, CardHeader, FullPageSpinner, Input, PageHeader, Table, Td, Th } from '@/components/ui'

interface Fee { method: string; fee_percent: number; fee_fixed: number }
interface ExpenseCategory { id: string; name: string; active: boolean }
const br = (n: number) => String(n).replace('.', ',')

export function SettingsPage() {
  return (
    <>
      <PageHeader title="Configurações" subtitle="Taxas de pagamento, categorias de produtos e de despesas." />
      <div className="space-y-5">
        <FeesCard />
        <CategoriesCard />
        <ExpenseCategoriesCard />
      </div>
    </>
  )
}

function FeesCard() {
  const qc = useQueryClient()
  const fees = useQuery({
    queryKey: ['fees'],
    queryFn: async () => {
      const { data, error } = await supabase.from('payment_method_fees').select('method, fee_percent, fee_fixed')
      if (error) throw error
      return data as Fee[]
    },
  })
  const [edits, setEdits] = useState<Record<string, { p: string; f: string }>>({})
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    try {
      for (const [method, e] of Object.entries(edits)) {
        const p = parseMoney(e.p), f = parseMoney(e.f)
        if (!Number.isFinite(p) || p < 0 || p >= 100 || !Number.isFinite(f) || f < 0) throw new Error(`Valores inválidos para ${paymentMethodLabel[method]}`)
        const { error } = await supabase.from('payment_method_fees').update({ fee_percent: p, fee_fixed: f }).eq('method', method)
        if (error) throw error
      }
      setEdits({})
      toast.success('Taxas atualizadas — valem para os próximos recebimentos')
      await qc.invalidateQueries({ queryKey: ['fees'] })
    } catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Card>
      <CardHeader title="Taxas por forma de pagamento" subtitle="Calculadas automaticamente em cada recebimento: valor × % + taxa fixa. Recebimentos já registrados não mudam."
        action={<Button size="sm" onClick={save} loading={busy} disabled={!Object.keys(edits).length}><Save className="size-4" /> Salvar</Button>} />
      {fees.isLoading ? <FullPageSpinner /> : (
        <Table>
          <thead><tr><Th>Forma</Th><Th>Taxa %</Th><Th>Taxa fixa (R$)</Th></tr></thead>
          <tbody>
            {fees.data?.sort((a, b) => a.method.localeCompare(b.method)).map((fee) => {
              const e = edits[fee.method] ?? { p: br(fee.fee_percent), f: br(fee.fee_fixed) }
              return (
                <tr key={fee.method}>
                  <Td className="font-medium">{paymentMethodLabel[fee.method]}</Td>
                  <Td><Input className="w-28" inputMode="decimal" value={e.p} onChange={(ev) => setEdits((s) => ({ ...s, [fee.method]: { ...e, p: ev.target.value } }))} /></Td>
                  <Td><Input className="w-28" inputMode="decimal" value={e.f} onChange={(ev) => setEdits((s) => ({ ...s, [fee.method]: { ...e, f: ev.target.value } }))} /></Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </Card>
  )
}

function CategoriesCard() {
  const qc = useQueryClient()
  const cats = useCategories()
  const [rows, setRows] = useState<Record<string, Partial<Record<keyof Category, string | boolean>>>>({})
  const [newName, setNewName] = useState('')

  async function saveRow(c: Category) {
    const r = rows[c.id]; if (!r) return
    const cost = r.default_unit_cost !== undefined ? parseMoney(String(r.default_unit_cost)) : c.default_unit_cost
    const price = r.default_sale_price !== undefined ? parseMoney(String(r.default_sale_price)) : c.default_sale_price
    if (!Number.isFinite(cost) || !Number.isFinite(price) || cost < 0 || price < 0) return toast.error('Valores inválidos')
    const { error } = await supabase.from('categories').update({
      name: (r.name as string | undefined)?.trim() || c.name, default_unit_cost: cost, default_sale_price: price,
      active: r.active !== undefined ? Boolean(r.active) : c.active,
    }).eq('id', c.id)
    if (error) return toast.error(errorMessage(error))
    setRows((s) => { const n = { ...s }; delete n[c.id]; return n })
    toast.success('Categoria salva')
    void qc.invalidateQueries({ queryKey: ['categories'] })
  }
  async function add() {
    if (!newName.trim()) return
    const { error } = await supabase.from('categories').insert({ name: newName.trim() })
    if (error) return toast.error(errorMessage(error))
    setNewName(''); void qc.invalidateQueries({ queryKey: ['categories'] })
  }

  return (
    <Card>
      <CardHeader title="Categorias de produtos" subtitle="Custo e preço de referência preenchem automaticamente o cadastro de novos produtos (editáveis por modelo)." />
      <Table>
        <thead><tr><Th>Nome</Th><Th>Custo ref. (R$)</Th><Th>Preço ref. (R$)</Th><Th>Ativa</Th><Th /></tr></thead>
        <tbody>
          {cats.data?.map((c) => {
            const r = rows[c.id] ?? {}
            const set = (k: keyof Category, v: string | boolean) => setRows((s) => ({ ...s, [c.id]: { ...s[c.id], [k]: v } }))
            return (
              <tr key={c.id}>
                <Td><Input value={(r.name as string) ?? c.name} onChange={(e) => set('name', e.target.value)} /></Td>
                <Td><Input className="w-28" inputMode="decimal" value={(r.default_unit_cost as string) ?? br(c.default_unit_cost)} onChange={(e) => set('default_unit_cost', e.target.value)} /></Td>
                <Td><Input className="w-28" inputMode="decimal" value={(r.default_sale_price as string) ?? br(c.default_sale_price)} onChange={(e) => set('default_sale_price', e.target.value)} /></Td>
                <Td><input type="checkbox" className="size-4 accent-brand-700" checked={(r.active as boolean) ?? c.active} onChange={(e) => set('active', e.target.checked)} /></Td>
                <Td><Button size="sm" variant="subtle" disabled={!rows[c.id]} onClick={() => saveRow(c)}>Salvar</Button></Td>
              </tr>
            )
          })}
        </tbody>
      </Table>
      <div className="flex gap-2 p-4"><Input placeholder="Nova categoria" value={newName} onChange={(e) => setNewName(e.target.value)} /><Button variant="outline" onClick={add}><Plus className="size-4" /> Adicionar</Button></div>
    </Card>
  )
}

function ExpenseCategoriesCard() {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const q = useQuery({
    queryKey: ['expense_categories'],
    queryFn: async () => {
      const { data, error } = await supabase.from('expense_categories').select('*').order('name')
      if (error) throw error
      return data as ExpenseCategory[]
    },
  })
  async function add() {
    if (!name.trim()) return
    const { error } = await supabase.from('expense_categories').insert({ name: name.trim() })
    if (error) return toast.error(errorMessage(error))
    setName(''); void qc.invalidateQueries({ queryKey: ['expense_categories'] })
  }
  async function toggle(c: ExpenseCategory) {
    const { error } = await supabase.from('expense_categories').update({ active: !c.active }).eq('id', c.id)
    if (error) return toast.error(errorMessage(error))
    void qc.invalidateQueries({ queryKey: ['expense_categories'] })
  }
  return (
    <Card>
      <CardHeader title="Categorias de despesas" subtitle="Usadas no módulo financeiro (ex.: frete, embalagens, marketing, aluguel)." />
      <div className="flex flex-wrap gap-2 p-4">
        {q.data?.length ? q.data.map((c) => (
          <button key={c.id} onClick={() => toggle(c)} title={c.active ? 'Clique para desativar' : 'Clique para ativar'}
            className={`rounded-full border px-3 py-1 text-sm ${c.active ? 'border-slate-300 text-slate-700' : 'border-dashed border-slate-300 text-slate-400 line-through'}`}>{c.name}</button>
        )) : <p className="text-sm text-slate-500">Nenhuma categoria cadastrada.</p>}
      </div>
      <div className="flex gap-2 border-t border-slate-100 p-4"><Input placeholder="Nova categoria de despesa" value={name} onChange={(e) => setName(e.target.value)} /><Button variant="outline" onClick={add}><Plus className="size-4" /> Adicionar</Button></div>
    </Card>
  )
}
