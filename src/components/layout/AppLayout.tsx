import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, Link } from 'react-router'
import {
  LayoutDashboard, ShoppingCart, Receipt, Package, Boxes, ClipboardList, Users, Settings, LogOut, Menu, X,
  Wallet, FileBarChart, ShieldCheck, Trophy, Plus, UserCog, Sun, Moon, Monitor, PackageCheck,
} from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { cn } from '@/lib/utils'
import { LOGO_MARK, LOGO_WORDMARK } from '@/lib/assets'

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


function useGroups() {
  const { isAdmin } = useAuth()
  return isAdmin ? adminNav : sellerNav
}

function matches(pathname: string, it: NavItem) {
  return it.end ? pathname === it.to : pathname === it.to || pathname.startsWith(it.to + '/')
}

// Seção ativa: a que contém a página aberta (a mais específica ganha)
function useActiveGroup() {
  const groups = useGroups()
  const { pathname } = useLocation()
  let best: { g: (typeof groups)[number]; len: number } | null = null
  for (const g of groups) for (const it of g.items) {
    if (matches(pathname, it) && (!best || it.to.length > best.len)) best = { g, len: it.to.length }
  }
  return best?.g ?? groups[0]
}

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className="flex size-10 items-center justify-center rounded-full bg-white shadow-card">
        <img src={LOGO_MARK} alt="" className="size-7" />
      </span>
      <span className="leading-none">
        <img src={LOGO_WORDMARK} alt="STARTAP" className="block h-4 w-auto dark:rounded dark:bg-[#fff] dark:px-1 dark:py-0.5 dark:box-content" />
        <span className="mt-1 block text-[11px] font-medium text-slate-500">NFC Manager</span>
      </span>
    </Link>
  )
}

// Abas em pílula da seção atual (barra superior)
function TopTabs() {
  const group = useActiveGroup()
  return (
    <nav aria-label={group.section} className="flex items-center gap-1 overflow-x-auto">
      {group.items.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          end={it.end}
          className={({ isActive }) => cn(
            'whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors',
            isActive ? 'bg-ink text-ink-fg' : 'text-slate-600 hover:bg-black/5 hover:text-navy',
          )}
        >
          {it.label}
        </NavLink>
      ))}
    </nav>
  )
}

// Barra lateral escura com um ícone por página
function Rail() {
  const groups = useGroups()
  return (
    <aside className="fixed bottom-4 left-4 top-[84px] z-20 hidden w-[60px] flex-col items-center rounded-[30px] border border-transparent bg-rail py-3 text-[rgb(255_255_255/0.6)] lg:flex dark:border-line">
      <div className="flex flex-1 flex-col items-center gap-1 overflow-y-auto">
        {groups.map((g, gi) => (
          <div key={g.section} className="flex flex-col items-center gap-1">
            {gi > 0 && <span className="my-1.5 h-px w-6 bg-[rgb(255_255_255/0.12)]" />}
            {g.items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                title={it.label}
                aria-label={it.label}
                className={({ isActive }) => cn(
                  'group relative flex size-10 items-center justify-center rounded-full transition-colors',
                  isActive ? 'bg-[#fff] text-[#0e1a3a]' : 'hover:bg-[rgb(255_255_255/0.1)] hover:text-[#fff]',
                )}
              >
                <it.icon className="size-[18px]" />
                <span className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-full bg-[#0e1a3a] px-3 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
                  {it.label}
                </span>
              </NavLink>
            ))}
          </div>
        ))}
      </div>
    </aside>
  )
}

// Lista completa (menu do celular)
function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const groups = useGroups()
  return (
    <nav className="space-y-5">
      {groups.map((g) => (
        <div key={g.section}>
          <p className="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-slate-400">{g.section}</p>
          <ul className="space-y-0.5">
            {g.items.map((it) => (
              <li key={it.to}>
                <NavLink
                  to={it.to}
                  end={it.end}
                  onClick={onNavigate}
                  className={({ isActive }) => cn(
                    'flex items-center gap-3 rounded-full px-3 py-2.5 text-[15px] font-medium transition-colors',
                    isActive ? 'bg-ink text-ink-fg' : 'text-slate-600 hover:bg-black/5 hover:text-navy',
                  )}
                >
                  <it.icon className="size-[18px] shrink-0 opacity-70" />
                  {it.label}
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

// Botão de tema: alterna Claro → Escuro → Automático. A escolha fica salva neste navegador.
function ThemeButton() {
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

  const next: Record<Theme, Theme> = { light: 'dark', dark: 'system', system: 'light' }
  const label = { light: 'Tema claro', dark: 'Tema escuro', system: 'Tema automático' }[theme]
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
  return (
    <IconButton onClick={() => setTheme(next[theme])} label={`${label} (clique para trocar)`}>
      <Icon className="size-[17px]" />
    </IconButton>
  )
}

function IconButton({ children, label, onClick }: { children: ReactNode; label: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label}
      className="flex size-10 items-center justify-center rounded-full border border-white/70 bg-surface text-slate-600 shadow-card transition-colors hover:bg-white hover:text-navy">
      {children}
    </button>
  )
}

function UserChip() {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const initials = (profile?.full_name || '?').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Conta"
        className="flex size-10 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white ring-2 ring-white">
        {initials}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fade-in absolute right-0 top-12 z-50 w-60 rounded-3xl border border-white/70 bg-surface p-2 shadow-xl">
            <div className="px-3 py-2.5">
              <p className="truncate text-sm font-semibold text-navy">{profile?.full_name}</p>
              <p className="text-xs text-slate-500">{profile?.role === 'admin' ? 'Administrador' : 'Sócio-operador'}</p>
            </div>
            <Link to="/conta" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-full px-3 py-2 text-sm text-slate-600 hover:bg-black/5 hover:text-navy">
              <UserCog className="size-4" /> Minha conta
            </Link>
            <button onClick={() => void signOut()} className="flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-sm text-slate-600 hover:bg-rose-50 hover:text-coral">
              <LogOut className="size-4" /> Sair
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export function AppLayout() {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const onNewSale = location.pathname === '/vendas/nova'
  useEffect(() => { setOpen(false) }, [location.pathname])

  return (
    <div className="min-h-full">
      {/* Barra superior */}
      <header className="sticky top-0 z-30 bg-canvas/85 backdrop-blur-md">
        <div className="flex h-[72px] items-center gap-4 px-4 lg:px-6">
          <div className="lg:w-[220px]"><Brand /></div>
          <div className="hidden min-w-0 flex-1 justify-center lg:flex"><TopTabs /></div>
          <div className="ml-auto flex items-center gap-2 lg:ml-0 lg:w-[220px] lg:justify-end">
            {!onNewSale && (
              <Link to="/vendas/nova" className="hidden h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-4 text-sm font-medium text-ink-fg hover:bg-ink/88 xl:flex">
                <Plus className="size-4" /> Nova venda
              </Link>
            )}
            <span className="hidden sm:block"><ThemeButton /></span>
            <span className="hidden lg:block"><UserChip /></span>
            <button onClick={() => setOpen(true)} className="flex size-10 items-center justify-center rounded-full border border-white/70 bg-surface text-navy shadow-card lg:hidden" aria-label="Abrir menu">
              <Menu className="size-5" />
            </button>
          </div>
        </div>
        {/* Abas da seção no celular */}
        <div className="px-4 pb-3 lg:hidden"><TopTabs /></div>
      </header>

      <Rail />

      {/* Menu deslizante (celular) */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-[#0e1a3a]/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-2 right-2 flex w-[19rem] max-w-[88vw] flex-col rounded-[28px] bg-surface shadow-2xl">
            <div className="flex flex-1 flex-col overflow-hidden p-4">
              <div className="flex items-center justify-between">
                <Brand />
                <button onClick={() => setOpen(false)} className="flex size-9 items-center justify-center rounded-full border border-line text-slate-500" aria-label="Fechar menu"><X className="size-4" /></button>
              </div>
              <div className="mt-6 flex-1 overflow-y-auto"><NavList onNavigate={() => setOpen(false)} /></div>
              <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                <ThemeButton />
                <MobileSignOut />
              </div>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[1360px] px-4 pb-28 pt-4 sm:px-6 lg:pb-12 lg:pl-[108px] lg:pr-8 lg:pt-6">
        <Outlet />
      </main>

      {/* Atalho de venda rápida no celular */}
      {!onNewSale && (
        <Link
          to="/vendas/nova"
          className="fixed bottom-5 right-5 z-20 flex h-14 items-center gap-2 rounded-full bg-ink px-6 font-medium text-ink-fg shadow-xl shadow-black/20 active:scale-[.98] lg:hidden"
        >
          <Plus className="size-5" /> Nova venda
        </Link>
      )}
    </div>
  )
}

function MobileSignOut() {
  const { profile, signOut } = useAuth()
  return (
    <button onClick={() => void signOut()} className="flex items-center gap-2 rounded-full px-3 py-2 text-sm text-slate-600 hover:text-coral">
      <span className="max-w-[9rem] truncate">{profile?.full_name}</span> <LogOut className="size-4" />
    </button>
  )
}
