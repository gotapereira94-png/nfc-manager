import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Search, ImageIcon } from 'lucide-react'
import { toast } from 'sonner'
import { rpc, useCategories, useProductCosts, useProducts, photoUrl } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { Product } from '@/lib/types'
import { money, int, parseMoney, pct } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { Badge, Button, Card, EmptyState, ErrorBox, Field, FullPageSpinner, Input, Modal, PageHeader, Select, Table, Td, Textarea, Th } from '@/components/ui'

export function ProductsPage() {
  const products = useProducts({ includeInactive: true })
  const costs = useProductCosts(true)
  const categories = useCategories()
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState('')
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('active')
  const [editing, setEditing] = useState<Product | 'new' | null>(null)

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase()
    return (products.data ?? []).filter((p) =>
      (!s || `${p.name} ${p.model} ${p.sku}`.toLowerCase().includes(s)) &&
      (!cat || p.category_id === cat) &&
      (status === 'all' || (status === 'active' ? p.active : !p.active)))
  }, [products.data, search, cat, status])

  return (
    <>
      <PageHeader
        title="Produtos"
        subtitle="Cadastro de modelos, custos e preços. O estoque é alterado apenas por movimentações."
        actions={<Button onClick={() => setEditing('new')}><Plus className="size-4" /> Novo produto</Button>}
      />
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Buscar por nome, modelo ou SKU" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select className="sm:w-48" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas as categorias</option>
            {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select className="sm:w-40" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
            <option value="all">Todos</option>
          </Select>
        </div>
        {products.isLoading ? <FullPageSpinner /> : products.error ? <div className="p-4"><ErrorBox error={errorMessage(products.error)} /></div> :
          rows.length === 0 ? (
            <EmptyState art="stock" title="Nenhum produto encontrado"
              description={products.data?.length ? 'Ajuste os filtros.' : 'Cadastre o primeiro modelo para começar a controlar o estoque.'}
              action={!products.data?.length && <Button onClick={() => setEditing('new')}><Plus className="size-4" /> Novo produto</Button>} />
          ) : (
            <Table>
              <thead><tr>
                <Th>Produto</Th><Th>SKU</Th><Th>Categoria</Th><Th className="text-right">Custo</Th><Th className="text-right">Preço</Th>
                <Th className="text-right">Margem</Th><Th className="text-right">Estoque</Th><Th>Status</Th><Th />
              </tr></thead>
              <tbody>
                {rows.map((p) => {
                  const cost = costs.data?.get(p.id)
                  const margin = cost !== undefined && p.sale_price > 0 ? (p.sale_price - cost) / p.sale_price : null
                  const low = p.active && p.stock_qty <= p.min_stock
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <Td><p className="font-medium text-slate-800">{p.name}</p><p className="text-xs text-slate-500">{p.model || '—'}</p></Td>
                      <Td className="font-mono text-xs">{p.sku}</Td>
                      <Td>{p.categories?.name}</Td>
                      <Td className="tabular text-right">{cost !== undefined ? money(cost) : <Badge tone="amber">Sem custo</Badge>}</Td>
                      <Td className="tabular text-right">{money(p.sale_price)}</Td>
                      <Td className="tabular text-right">{margin !== null ? pct(margin) : '—'}</Td>
                      <Td className="tabular text-right">
                        <span className={low ? 'font-semibold text-amber-600' : ''}>{int(p.stock_qty)}</span>
                        <span className="text-xs text-slate-400"> / mín {p.min_stock}</span>
                      </Td>
                      <Td>{p.active ? <Badge tone="green">Ativo</Badge> : <Badge>Inativo</Badge>}</Td>
                      <Td className="text-right"><Button variant="ghost" size="sm" onClick={() => setEditing(p)}><Pencil className="size-4" /> Editar</Button></Td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
          )}
      </Card>
      {editing && (
        <ProductForm
          product={editing === 'new' ? null : editing}
          cost={editing !== 'new' ? costs.data?.get(editing.id) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

function ProductForm({ product, cost, onClose }: { product: Product | null; cost?: number; onClose: () => void }) {
  const qc = useQueryClient()
  const categories = useCategories()
  const [form, setForm] = useState({
    name: product?.name ?? '',
    model: product?.model ?? '',
    sku: product?.sku ?? '',
    category_id: product?.category_id ?? '',
    description: product?.description ?? '',
    unit_cost: cost !== undefined ? String(cost).replace('.', ',') : '',
    sale_price: product ? String(product.sale_price).replace('.', ',') : '',
    min_stock: String(product?.min_stock ?? 5),
    active: product?.active ?? true,
  })
  const [photoPath, setPhotoPath] = useState<string | null>(product?.photo_path ?? null)
  const [preview, setPreview] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { void photoUrl(photoPath).then(setPreview) }, [photoPath])

  // Ao escolher categoria em um produto novo, sugere custo e preço de referência
  function onCategory(id: string) {
    const c = categories.data?.find((x) => x.id === id)
    setForm((f) => ({
      ...f, category_id: id,
      ...(!product && c ? {
        unit_cost: f.unit_cost || String(c.default_unit_cost).replace('.', ','),
        sale_price: f.sale_price || String(c.default_sale_price).replace('.', ','),
      } : {}),
    }))
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const unitCost = parseMoney(form.unit_cost)
    const salePrice = parseMoney(form.sale_price)
    const minStock = Number(form.min_stock)
    if (!form.name.trim() || !form.sku.trim() || !form.category_id) return setError('Preencha nome, SKU e categoria.')
    if (!Number.isFinite(unitCost) || unitCost < 0) return setError('Custo unitário inválido.')
    if (!Number.isFinite(salePrice) || salePrice < 0) return setError('Preço de venda inválido.')
    if (!Number.isInteger(minStock) || minStock < 0) return setError('Estoque mínimo inválido.')
    setBusy(true)
    try {
      let path = photoPath
      if (file) {
        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
        path = `${crypto.randomUUID()}.${ext}`
        const { error: upErr } = await supabase.storage.from('product-photos').upload(path, file, { contentType: file.type })
        if (upErr) throw upErr
      }
      await rpc('upsert_product', {
        p_id: product?.id ?? null, p_name: form.name, p_model: form.model, p_sku: form.sku,
        p_category_id: form.category_id, p_description: form.description || null, p_photo_path: path,
        p_unit_cost: unitCost, p_sale_price: salePrice, p_min_stock: minStock, p_active: form.active,
      })
      toast.success(product ? 'Produto atualizado' : 'Produto cadastrado')
      await Promise.all([qc.invalidateQueries({ queryKey: ['products'] }), qc.invalidateQueries({ queryKey: ['product_costs'] })])
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={product ? 'Editar produto' : 'Novo produto'} wide
      description={product ? `Estoque atual: ${product.stock_qty} un. (altere pelo módulo de estoque)` : 'O estoque inicial é lançado depois, pelo inventário.'}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <ErrorBox error={error} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome do produto"><Input required value={form.name} onChange={set('name')} placeholder="Ex.: Placa NFC Avaliação Google" /></Field>
          <Field label="Modelo"><Input value={form.model} onChange={set('model')} placeholder="Ex.: Preta fosca" /></Field>
          <Field label="SKU / código" hint="Único. Será salvo em maiúsculas."><Input required value={form.sku} onChange={set('sku')} /></Field>
          <Field label="Categoria">
            <Select required value={form.category_id} onChange={(e) => onCategory(e.target.value)}>
              <option value="">Selecione…</option>
              {categories.data?.filter((c) => c.active || c.id === form.category_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Custo unitário (R$)"><Input inputMode="decimal" required value={form.unit_cost} onChange={set('unit_cost')} /></Field>
          <Field label="Preço de venda padrão (R$)"><Input inputMode="decimal" required value={form.sale_price} onChange={set('sale_price')} /></Field>
          <Field label="Estoque mínimo (alerta)"><Input type="number" min={0} value={form.min_stock} onChange={set('min_stock')} /></Field>
          <Field label="Status">
            <Select value={form.active ? '1' : '0'} onChange={(e) => setForm((f) => ({ ...f, active: e.target.value === '1' }))}>
              <option value="1">Ativo</option><option value="0">Inativo</option>
            </Select>
          </Field>
        </div>
        <Field label="Descrição"><Textarea value={form.description} onChange={set('description')} /></Field>
        <div className="flex items-center gap-4">
          <div className="flex size-20 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
            {file ? <img src={URL.createObjectURL(file)} className="size-full object-cover" alt="" /> :
              preview ? <img src={preview} className="size-full object-cover" alt="" /> : <ImageIcon className="size-6 text-slate-300" />}
          </div>
          <div className="space-y-2 text-sm">
            <Input type="file" accept="image/*" className="h-auto py-1.5" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            {(photoPath || file) && <button type="button" className="text-xs text-rose-600 hover:underline" onClick={() => { setFile(null); setPhotoPath(null) }}>Remover foto</button>}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Salvar</Button>
        </div>
      </form>
    </Modal>
  )
}
