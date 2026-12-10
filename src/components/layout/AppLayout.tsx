import { useEffect, useState, type ComponentType } from 'react'
import { NavLink, Outlet, useLocation, Link } from 'react-router'
import {
  LayoutDashboard, ShoppingCart, Receipt, Package, Boxes, ClipboardList, Users, Settings, LogOut, Menu, X,
  Wallet, FileBarChart, ShieldCheck, Trophy, Plus, UserCog, Sun, Moon, Monitor, PackageCheck,
} from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { cn } from '@/lib/utils'
import { LOGO_FULL, LOGO_MARK } from '@/lib/assets'

interface NavItem { to: string; label: string; icon: ComponentType<{ className?: string }>; end?: boolean }

const adminNav: { section: string; items: NavItem[] }[] = [
  { section: 'Visão geral', items: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  ] },
  { section: 'Vendas', items: [
    { to: '/vendas/nova', label: 'Nova venda', icon: ShoppingCart },
    { to: '/vendas', label: 'Vendas', icon: Receipt, end: true },
    { to: '/vendedores', label: 'Vendedores', icon: Users, end: true },
    { to: '/ranking', label: 'Desempenho', icon: Trophy },
  ] },
  { section: 'Estoque', items: [
    { to: '/produtos', label: 'Produtos', icon: Package },
    { to: '/estoque', label: 'Estoque', icon: Boxes },
    { to: '/estoque-vendedores', label: 'Estoque por vendedor', icon: PackageCheck },
    { to: '/inventario', label: 'Inventário', icon: ClipboardList },
  ] },
  { section: 'Gestão', items: [
    { to: '/financeiro', label: 'Financeiro', icon: Wallet },
    { to: '/relatorios', label: 'Relatórios', icon: FileBarChart },
    { to: '/auditoria', label: 'Auditoria', icon: ShieldCheck },
    { to: '/configuracoes', label: 'Configurações', icon: Settings },
    { to: '/conta', label: 'Minha conta', icon: UserCog },
  ] },
]

const sellerNav: { section: string; items: NavItem[] }[] = [
  { section: 'Meu espaço', items: [
    { to: '/', label: 'Meu desempenho', icon: LayoutDashboard, end: true },
    { to: '/vendas/nova', label: 'Nova venda', icon: ShoppingCart },
    { to: '/vendas', label: 'Minhas vendas', icon: Receipt, end: true },
    { to: '/estoque-vendedores', label: 'Meu estoque', icon: PackageCheck },
    { to: '/estoque', label: 'Estoque disponível', icon: Boxes },
    { to: '/conta', label: 'Minha conta', icon: UserCog },
  ] },
]

function Brand({ compact }: { compact?: boolean }) {
  return compact ? (
    <div className="flex items-center gap-2">
      <img src={LOGO_MARK} alt="" className="size-9" />
      <div className="leading-tight">
        <p className="text-sm font-extrabold tracking-tight text-navy">NFC Manager</p>
        <p className="text-[11px] font-medium text-slate-500">STARTAP</p>
      </div>
    </div>
  ) : (
    <div className="px-2">
      <img src={LOGO_FULL} alt="STARTAP — Conectando marcas a pessoas" className="mx-auto h-auto w-[150px]" />
      <p className="mt-2 text-center text-[11px] font-semibold text-slate-400">NFC Manager</p>
    </div>
  )
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { isAdmin } = useAuth()
  const groups = isAdmin ? adminNav : sellerNav
  return (
    <nav className="space-y-5">
      {groups.map((g) => (
        <div key={g.section}>
          <p className="mb-1.5 px-3 text-[11px] font-bold text-slate-400">{g.section}</p>
          <ul className="space-y-0.5">
            {g.items.map((it) => (
              <li key={it.to}>
                <NavLink
                  to={it.to}
                  end={it.end}
                  onClick={onNavigate}
                  className={({ isActive }) => cn(
                    'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-600 hover:bg-slate-50 hover:text-navy',
                  )}
                >
                  {({ isActive }) => (<>
                    {isActive && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-brand-600" />}
                    <it.icon className={cn('size-[18px] shrink-0', isActive ? 'text-brand-600' : 'text-slate-400 group-hover:text-slate-600')} />
                    {it.label}
                  </>)}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

type Theme = 'light' | 'dark' | 'system'
const THEME_KEY = 'nfc-theme'

function readTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY)
    return t === 'dark' || t === 'system' ? t : 'light'
  } catch { return 'light' }
}

function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

// Seletor de tema: Claro, Escuro ou Automático (segue o sistema). A escolha fica salva neste navegador.
function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme)

  useEffect(() => {
    applyTheme(theme)
    try { localStorage.setItem(THEME_KEY, theme) } catch { /* navegador sem armazenamento */ }
    if (theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [theme])

  const options: { value: Theme; label: string; icon: ComponentType<{ className?: string }> }[] = [
    { value: 'light', label: 'Claro', icon: Sun },
    { value: 'dark', label: 'Escuro', icon: Moon },
    { value: 'system', label: 'Auto', icon: Monitor },
  ]

  return (
    <div role="radiogroup" aria-label="Tema" className="mb-3 grid grid-cols-3 gap-1 rounded-xl border border-slate-200/70 bg-slate-50/80 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={theme === o.value}
          onClick={() => setTheme(o.value)}
          title={o.value === 'system' ? 'Automático (segue o sistema)' : o.label}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors',
            theme === o.value ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700',
          )}
        >
          <o.icon className="size-3.5" /> {o.label}
        </button>
      ))}
    </div>
  )
}

function UserBox() {
  const { profile, signOut } = useAuth()
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/80 p-3">
      <div className="flex size-10 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-bold text-white shadow-sm">
        {(profile?.full_name || '?').slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-navy">{profile?.full_name}</p>
        <p className="text-xs text-slate-500">{profile?.role === 'admin' ? 'Administrador' : 'Sócio-operador'}</p>
      </div>
      <button onClick={() => void signOut()} className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-coral" title="Sair" aria-label="Sair">
        <LogOut className="size-4" />
      </button>
    </div>
  )
}

export function AppLayout() {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const onNewSale = location.pathname === '/vendas/nova'

  return (
    <div className="min-h-full lg:pl-72">
      {/* Menu lateral (computador) */}
      <aside className="fixed inset-y-0 left-0 hidden w-72 flex-col border-r border-slate-200/70 bg-white lg:flex">
        <div className="brand-stripe h-1 w-full" />
        <div className="flex flex-1 flex-col overflow-hidden px-4 pb-4 pt-6">
          <Brand />
          <div className="mt-6 flex-1 overflow-y-auto pr-1"><NavList /></div>
          <ThemeToggle />
          <UserBox />
        </div>
      </aside>

      {/* Barra superior (celular) */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur lg:hidden">
        <div className="brand-stripe h-1 w-full" />
        <div className="flex h-14 items-center justify-between px-4">
          <Brand compact />
          <button onClick={() => setOpen(true)} className="-mr-1 rounded-xl p-2 text-navy hover:bg-slate-100" aria-label="Abrir menu"><Menu className="size-6" /></button>
        </div>
      </header>

      {/* Menu deslizante (celular) */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[19rem] max-w-[88vw] flex-col bg-white shadow-2xl">
            <div className="brand-stripe h-1 w-full" />
            <div className="flex flex-1 flex-col overflow-hidden px-4 pb-4 pt-4">
              <div className="flex items-center justify-between">
                <Brand compact />
                <button onClick={() => setOpen(false)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Fechar menu"><X className="size-5" /></button>
              </div>
              <div className="mt-6 flex-1 overflow-y-auto"><NavList onNavigate={() => setOpen(false)} /></div>
              <ThemeToggle />
              <UserBox />
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 lg:px-10 lg:py-9 lg:pb-12">
        <Outlet />
      </main>

      {/* Atalho de venda rápida no celular */}
      {!onNewSale && (
        <Link
          to="/vendas/nova"
          className="fixed bottom-5 right-5 z-20 flex h-14 items-center gap-2 rounded-2xl bg-gradient-to-r from-brand-600 to-brand-700 px-5 font-semibold text-white shadow-xl shadow-brand-700/30 active:scale-[.98] lg:hidden"
        >
          <Plus className="size-5" /> Nova venda
        </Link>
      )}
    </div>
  )
}
