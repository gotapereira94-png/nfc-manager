import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { BarChart3, KeyRound, Pencil, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { rpc, useProfiles } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { Profile, UserRole } from '@/lib/types'
import { dateOnly } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { Badge, Button, Card, EmptyState, ErrorBox, Field, FullPageSpinner, Input, Modal, PageHeader, Select, Table, Td, Th } from '@/components/ui'

async function callAdminUsers(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) {
    // Extrai a mensagem do corpo da resposta, quando houver
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      const b = await ctx.json().catch(() => null)
      if (b?.error) throw new Error(b.error)
    }
    throw new Error('Não foi possível falar com a função "admin-users". Verifique se ela foi publicada no Supabase (veja o README).')
  }
  if (data?.error) throw new Error(data.error)
  return data
}

export function SellersPage() {
  const profiles = useProfiles()
  const { profile: me } = useAuth()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Profile | null>(null)
  const [resetting, setResetting] = useState<Profile | null>(null)

  return (
    <>
      <PageHeader title="Vendedores e usuários" subtitle="Cada pessoa tem seu próprio login. As vendas ficam sempre vinculadas a quem as registrou."
        actions={<Button onClick={() => setCreating(true)}><UserPlus className="size-4" /> Novo vendedor</Button>} />
      <Card>
        {profiles.isLoading ? <FullPageSpinner /> : profiles.error ? <div className="p-4"><ErrorBox error={errorMessage(profiles.error)} /></div> :
          !profiles.data?.length ? <EmptyState title="Nenhum usuário" /> : (
            <Table>
              <thead><tr><Th>Nome</Th><Th>E-mail</Th><Th>Telefone</Th><Th>Perfil</Th><Th>Status</Th><Th>Desde</Th><Th /></tr></thead>
              <tbody>
                {profiles.data.map((p) => (
                  <tr key={p.id}>
                    <Td className="font-medium">{p.full_name}{p.id === me?.id && <span className="ml-1 text-xs text-slate-400">(você)</span>}</Td>
                    <Td className="text-slate-600">{p.email}</Td>
                    <Td className="text-slate-600">{p.phone || '—'}</Td>
                    <Td>{p.role === 'admin' ? <Badge tone="brand">Administrador</Badge> : <Badge>Vendedor</Badge>}</Td>
                    <Td>{p.active ? <Badge tone="green">Ativo</Badge> : <Badge tone="red">Inativo</Badge>}</Td>
                    <Td>{dateOnly(p.created_at)}</Td>
                    <Td className="whitespace-nowrap text-right">
                      <Link to={`/vendedores/${p.id}`}><Button size="sm" variant="ghost"><BarChart3 className="size-4" /> Desempenho</Button></Link>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(p)}><Pencil className="size-4" /> Editar</Button>
                      <Button size="sm" variant="ghost" onClick={() => setResetting(p)}><KeyRound className="size-4" /> Senha</Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
      </Card>
      {creating && <CreateModal onClose={() => setCreating(false)} />}
      {editing && <EditModal user={editing} isSelf={editing.id === me?.id} onClose={() => setEditing(null)} />}
      {resetting && <PasswordModal user={resetting} onClose={() => setResetting(null)} />}
    </>
  )
}

function CreateModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ full_name: '', email: '', phone: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      await callAdminUsers({ action: 'create', ...f })
      toast.success('Vendedor criado. Envie o e-mail e a senha provisória para ele.')
      await qc.invalidateQueries({ queryKey: ['profiles'] })
      onClose()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Novo vendedor" description="O usuário é criado com perfil de vendedor. Você pode promovê-lo depois.">
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox error={error} />}
        <Field label="Nome completo"><Input required value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="E-mail (login)"><Input type="email" required value={f.email} onChange={set('email')} /></Field>
        <Field label="Telefone"><Input value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Senha provisória" hint="Mínimo de 8 caracteres."><Input type="text" required minLength={8} value={f.password} onChange={set('password')} autoComplete="new-password" /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={busy}>Criar</Button></div>
      </form>
    </Modal>
  )
}

function EditModal({ user, isSelf, onClose }: { user: Profile; isSelf: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ full_name: user.full_name, phone: user.phone ?? '', role: user.role, active: user.active })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      await rpc('admin_update_user', { p_user_id: user.id, p_full_name: f.full_name, p_phone: f.phone, p_role: f.role, p_active: f.active })
      if (f.active !== user.active) {
        // Bloqueia/desbloqueia também o login. Mesmo sem a função, o usuário inativo não acessa nenhum dado (RLS).
        try { await callAdminUsers({ action: 'set_access', user_id: user.id, active: f.active }) }
        catch (err) { toast.warning(`Perfil atualizado, mas o login não foi bloqueado: ${errorMessage(err)}`) }
      }
      toast.success('Usuário atualizado')
      await qc.invalidateQueries({ queryKey: ['profiles'] })
      onClose()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Editar ${user.full_name}`} description={user.email ?? undefined}>
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox error={error} />}
        <Field label="Nome completo"><Input required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
        <Field label="Telefone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Perfil">
            <Select value={f.role} disabled={isSelf} onChange={(e) => setF({ ...f, role: e.target.value as UserRole })}>
              <option value="vendedor">Vendedor</option><option value="admin">Administrador</option>
            </Select>
          </Field>
          <Field label="Status">
            <Select value={f.active ? '1' : '0'} disabled={isSelf} onChange={(e) => setF({ ...f, active: e.target.value === '1' })}>
              <option value="1">Ativo</option><option value="0">Inativo</option>
            </Select>
          </Field>
        </div>
        <p className="text-xs text-slate-500">Usuários inativos perdem o acesso imediatamente; o histórico de vendas é preservado.</p>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={busy}>Salvar</Button></div>
      </form>
    </Modal>
  )
}

function PasswordModal({ user, onClose }: { user: Profile; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      await callAdminUsers({ action: 'reset_password', user_id: user.id, password })
      toast.success('Senha redefinida'); onClose()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Redefinir senha de ${user.full_name}`}>
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox error={error} />}
        <Field label="Nova senha provisória" hint="Mínimo de 8 caracteres."><Input required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={busy}>Redefinir</Button></div>
      </form>
    </Modal>
  )
}
