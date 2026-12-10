import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '@/auth/AuthProvider'
import { Button, Field, Input, ErrorBox } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { supabaseConfigured } from '@/lib/supabase'
import { LOGO_FULL, LOGO_MARK, LOGO_WORDMARK } from '@/lib/assets'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { Lottie } from '@/components/Lottie'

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
    <div className="flex min-h-full bg-canvas p-3 sm:p-4">
      {/* Painel da marca */}
      <div className="relative hidden flex-1 flex-col overflow-hidden rounded-[32px] bg-[#0e1a3a] p-10 text-white lg:flex xl:p-12">
        {/* Órbita azul, como no logo */}
        <svg className="pointer-events-none absolute -right-24 top-16 w-[560px] opacity-90" viewBox="0 0 560 360" fill="none" aria-hidden>
          <ellipse cx="280" cy="180" rx="270" ry="120" transform="rotate(-18 280 180)" stroke="#1a6ee8" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round" />
          <ellipse cx="280" cy="180" rx="200" ry="84" transform="rotate(-18 280 180)" stroke="rgb(255 255 255 / 0.08)" strokeWidth="1.5" />
          <circle cx="510" cy="96" r="6" fill="#f5a700" />
          <circle cx="62" cy="262" r="4" fill="#1e9e3a" />
          <circle cx="402" cy="290" r="3" fill="#e63323" />
        </svg>

        {/* Selo com o nome do logo original */}
        <div className="relative flex w-fit items-center gap-3 rounded-full bg-[#fff] py-2 pl-2 pr-5">
          <img src={LOGO_MARK} alt="" className="size-9" />
          <img src={LOGO_WORDMARK} alt="STARTAP" className="h-[18px] w-auto" />
          <span className="h-5 w-px bg-[#dde3ea]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0e1a3a]/60">NFC Manager</span>
        </div>

        {/* Logo grande numa placa branca, como as placas NFC da STARTAP */}
        <div className="relative flex flex-1 items-center justify-center py-8">
          <div className="relative">
            <div className="absolute inset-0 translate-x-3 translate-y-3 rotate-[-4deg] rounded-[40px] bg-brand-600" aria-hidden />
            <div className="absolute inset-0 -translate-x-2 translate-y-1 rotate-[3deg] rounded-[40px] bg-sun" aria-hidden />
            <div className="relative rotate-[-1.5deg] rounded-[40px] bg-[#fff] px-10 py-8 shadow-2xl shadow-black/40">
              <img src={LOGO_FULL} alt="STARTAP — Conectando marcas a pessoas" className="w-[260px] xl:w-[300px]" />
            </div>
          </div>
        </div>

        <div className="relative max-w-xl">
          <p className="mb-4 flex items-center gap-3 text-[13px] font-medium text-[rgb(255_255_255/0.55)]">
            <span className="brand-stripe h-1 w-10 rounded-full" /> Conectando marcas a pessoas
          </p>
          <h2 className="text-[44px] font-medium leading-[1.03] tracking-[-0.04em] xl:text-[56px]">
            Cada placa, cada venda, <span className="text-sun">cada centavo.</span>
          </h2>
        </div>

        <div className="relative mt-8 grid grid-cols-3 gap-3">
          {([
            ['Estoque', 'Placas e cartões em tempo real', 'bg-brand-600 text-white'],
            ['Vendas', 'Por vendedor, direto do celular', 'bg-sun text-[#0e1a3a]'],
            ['Lucro', 'Real, já com taxas e despesas', 'bg-leaf text-white'],
          ] as const).map(([t, d, c]) => (
            <div key={t} className={`flex min-h-[128px] flex-col rounded-3xl p-5 ${c}`}>
              <div className="flex items-start justify-between">
                <p className="text-[15px] font-medium">{t}</p>
                <span className="flex size-7 items-center justify-center rounded-full border border-current/25"><ArrowUpRight className="size-3.5" /></span>
              </div>
              <p className="mt-auto text-[13px] leading-snug opacity-80">{d}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Formulário */}
      <div className="flex w-full flex-col lg:w-[520px] lg:shrink-0">
        <div className="flex items-center gap-3 px-3 pt-3 lg:hidden">
          <span className="flex size-10 items-center justify-center rounded-full bg-white shadow-card"><img src={LOGO_MARK} alt="" className="size-7" /></span>
          <span className="leading-none">
            <img src={LOGO_WORDMARK} alt="STARTAP" className="h-4 w-auto" />
            <span className="mt-1 block text-[11px] font-medium text-slate-500">NFC Manager</span>
          </span>
        </div>
        <div className="flex flex-1 items-center justify-center px-3 py-10 sm:px-10">
          <form onSubmit={onSubmit} className="fade-in w-full max-w-sm space-y-5">
            <Lottie name="login" label="Empresária analisando gráficos" className="-mb-2 -ml-4 h-48 w-48" />
            <div className="mb-8">
              <h1 className="text-[40px] font-medium leading-none tracking-[-0.04em] text-navy">Entrar</h1>
              <p className="mt-3 text-[15px] text-slate-500">Use o e-mail e a senha que o administrador criou para você.</p>
            </div>
            {!supabaseConfigured && (
              <ErrorBox error="Sistema ainda não conectado ao banco de dados (Supabase). Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY." />
            )}
            {error && <ErrorBox error={error} />}
            <Field label="E-mail">
              <Input type="email" autoComplete="email" required placeholder="voce@startap.com.br" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12" />
            </Field>
            <Field label="Senha">
              <Input type="password" autoComplete="current-password" required placeholder="Sua senha" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12" />
            </Field>
            <Button type="submit" size="lg" className="mt-2 w-full" loading={busy}>
              Entrar <ArrowRight className="size-4" />
            </Button>
            <p className="pt-6 text-center text-xs text-slate-400">Esqueceu a senha? Fale com o administrador.</p>
          </form>
        </div>
      </div>
    </div>
  )
}
