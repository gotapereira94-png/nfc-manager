// Supabase Edge Function: admin-users
// Cria logins de vendedores e bloqueia/desbloqueia acessos.
// A service role key fica SOMENTE aqui (variável SUPABASE_SERVICE_ROLE_KEY, injetada pelo Supabase).
// Só executa se quem chama for um administrador ativo.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const authHeader = req.headers.get('Authorization') ?? ''

  // Cliente com a identidade de quem chamou (respeita RLS) para verificar se é admin
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } })
  const { data: isAdmin, error: adminErr } = await caller.rpc('is_admin')
  if (adminErr || isAdmin !== true) return json({ error: 'Acesso negado: apenas administradores' }, 403)

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })
  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'JSON inválido' }, 400) }

  try {
    switch (body.action) {
      case 'create': {
        const email = String(body.email ?? '').trim().toLowerCase()
        const password = String(body.password ?? '')
        const fullName = String(body.full_name ?? '').trim()
        if (!email || !fullName) return json({ error: 'Informe nome e e-mail' }, 400)
        if (password.length < 8) return json({ error: 'A senha deve ter ao menos 8 caracteres' }, 400)
        const { data, error } = await admin.auth.admin.createUser({
          email, password, email_confirm: true, user_metadata: { full_name: fullName },
        })
        if (error) return json({ error: error.message }, 400)
        // Perfil é criado pelo trigger como "vendedor"; completa telefone
        if (body.phone) await admin.from('profiles').update({ phone: String(body.phone) }).eq('id', data.user.id)
        return json({ id: data.user.id })
      }
      case 'set_access': {
        const userId = String(body.user_id ?? '')
        const active = Boolean(body.active)
        const { data: me } = await caller.auth.getUser()
        if (me.user?.id === userId && !active) return json({ error: 'Você não pode bloquear o próprio acesso' }, 400)
        const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' })
        if (error) return json({ error: error.message }, 400)
        return json({ ok: true })
      }
      case 'reset_password': {
        const userId = String(body.user_id ?? '')
        const password = String(body.password ?? '')
        if (password.length < 8) return json({ error: 'A senha deve ter ao menos 8 caracteres' }, 400)
        const { error } = await admin.auth.admin.updateUserById(userId, { password })
        if (error) return json({ error: error.message }, 400)
        return json({ ok: true })
      }
      default:
        return json({ error: 'Ação inválida' }, 400)
    }
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
