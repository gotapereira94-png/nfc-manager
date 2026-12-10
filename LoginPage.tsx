import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '@/auth/AuthProvider'
import { Button, Field, Input, ErrorBox } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { supabaseConfigured } from '@/lib/supabase'
import { LOGO_FULL } from '@/lib/assets'

export function LoginPage() {
  const { session, signIn } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (session) return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/'} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try { await signIn(email.trim(), password) } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div className="relative flex min-h-full overflow-hidden bg-white">
      {/* Painel da marca */}
      <div className="relative hidden flex-1 items-center justify-center overflow-hidden bg-[#f4f7fd] lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-brand-600/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 size-[28rem] rounded-full bg-sun/20 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-1/4 size-72 rounded-full bg-coral/10 blur-3xl" />
        <div className="pointer-events-none absolute bottom-10 right-16 size-56 rounded-full bg-leaf/10 blur-3xl" />
        <div className="relative max-w-lg px-12 text-center">
          <img src={LOGO_FULL} alt="STARTAP — Conectando marcas a pessoas" className="mx-auto w-[340px] drop-shadow-sm" />
          <h2 className="mt-10 text-3xl font-extrabold leading-tight tracking-tight text-navy text-balance">
            Estoque, vendas e financeiro em um só lugar.
          </h2>
          <p className="mx-auto mt-3 max-w-md text-slate-500">
            Controle cada placa e cartão NFC, acompanhe cada vendedor e saiba o lucro real da operação.
          </p>
          <div className="mx-auto mt-8 grid max-w-md grid-cols-3 gap-3 text-left">
            {[['Estoque', 'em tempo real', 'bg-brand-600'], ['Vendas', 'por vendedor', 'bg-leaf'], ['Lucro', 'real', 'bg-sun']].map(([t, d, c]) => (
              <div key={t} className="rounded-2xl border border-white bg-white/70 p-3 shadow-card backdrop-blur">
                <span className={`mb-2 block h-1.5 w-8 rounded-full ${c}`} />
                <p className="text-sm font-bold text-navy">{t}</p>
                <p className="text-xs text-slate-500">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Formulário */}
      <div className="flex w-full flex-col lg:w-[520px] lg:shrink-0">
        <div className="brand-stripe h-1.5 w-full" />
        <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
          <form onSubmit={onSubmit} className="fade-in w-full max-w-sm space-y-5">
            <img src={LOGO_FULL} alt="STARTAP" className="mx-auto mb-4 w-48 lg:hidden" />
            <div>
              <p className="text-sm font-semibold text-brand-600">NFC Manager</p>
              <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy">Bem-vindo de volta</h1>
              <p className="mt-2 text-sm text-slate-500">Entre com o e-mail e a senha fornecidos pelo administrador.</p>
            </div>
            {!supabaseConfigured && (
              <ErrorBox error="Sistema ainda não conectado ao banco de dados (Supabase). Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY." />
            )}
            {error && <ErrorBox error={error} />}
            <Field label="E-mail">
              <Input type="email" autoComplete="email" required placeholder="voce@empresa.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Senha">
              <Input type="password" autoComplete="current-password" required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Button type="submit" size="lg" className="w-full" loading={busy}>Entrar</Button>
            <p className="pt-4 text-center text-xs text-slate-400">Acesso restrito a usuários autorizados · STARTAP</p>
          </form>
        </div>
      </div>
    </div>
  )
}
