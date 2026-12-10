import * as Dialog from '@radix-ui/react-dialog'
import { Loader2, X } from 'lucide-react'
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
import { paymentStatusLabel } from '@/lib/format'
import { LOGO_MARK } from '@/lib/assets'
import { Lottie, type LottieName } from './Lottie'

// ---------- Botão ----------
type Variant = 'primary' | 'outline' | 'ghost' | 'danger' | 'subtle'
const variants: Record<Variant, string> = {
  primary: 'bg-ink text-ink-fg hover:bg-ink/88',
  outline: 'border border-line bg-surface text-navy hover:bg-white',
  ghost: 'text-slate-600 hover:bg-black/5',
  danger: 'bg-coral text-white hover:bg-[#c92a1c]',
  subtle: 'bg-brand-600 text-white hover:bg-brand-700',
}
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, className, children, disabled, ...props }, ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-all active:scale-[.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        size === 'sm' && 'h-8 px-3.5 text-[13px]',
        size === 'md' && 'h-10 px-5 text-sm',
        size === 'lg' && 'h-12 px-7 text-[15px]',
        variants[variant],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  )
})

// ---------- Campos ----------
const fieldBase =
  'w-full rounded-xl border border-line bg-white px-3.5 text-[15px] text-navy placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 disabled:bg-slate-100'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(fieldBase, 'h-11', className)} {...p} />
})
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...p }, ref) {
  return <select ref={ref} className={cn(fieldBase, 'h-11 pr-8', className)} {...p} />
})
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(fieldBase, 'min-h-20 py-2', className)} {...p} />
})

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block space-y-1.5', className)}>
      <span className="text-[13px] font-medium text-slate-600">{label}</span>
      {children}
      {error ? <span className="block text-xs text-rose-600">{error}</span> : hint ? <span className="block text-xs text-slate-500">{hint}</span> : null}
    </label>
  )
}

// ---------- Estrutura ----------
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-panel border border-white/70 bg-surface shadow-card', className)}>{children}</div>
}
export function CardHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-5 sm:px-6">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <h3 className="text-[17px] font-medium text-navy">{title}</h3>
        {subtitle && <p className="text-[13px] text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: string; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="fade-in mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="mb-1.5 text-[13px] font-medium text-slate-500 first-letter:uppercase">{eyebrow}</p>}
        <h1 className="text-[32px] font-medium leading-[1.05] tracking-[-0.035em] text-navy sm:text-[44px]">{title}</h1>
        {subtitle && <p className="mt-2 text-[15px] text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export type Accent = 'blue' | 'green' | 'yellow' | 'red' | 'navy'
const accents: Record<Accent, string> = {
  blue: 'text-brand-600', green: 'text-leaf', yellow: 'text-[#c98400]', red: 'text-coral', navy: 'text-navy',
}
// Cartões sólidos nas cores da marca (os números de destaque)
const solids: Record<Accent, string> = {
  blue: 'bg-brand-600 text-white', navy: 'bg-[#0e1a3a] text-white', green: 'bg-leaf text-white',
  yellow: 'bg-sun text-[#0e1a3a]', red: 'bg-coral text-white',
}
export function StatCard({ label, value, hint, tone = 'default', icon, accent = 'blue', solid }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'positive' | 'warning' | 'negative' | 'brand'; icon?: ReactNode; accent?: Accent; solid?: boolean }) {
  return (
    <div className={cn('fade-in relative flex min-h-[132px] flex-col rounded-panel p-4 sm:p-5',
      solid ? solids[accent] : 'border border-white/70 bg-surface shadow-card')}>
      <div className="flex items-start justify-between gap-3">
        <p className={cn('text-[13px] font-medium', solid ? 'opacity-85' : 'text-slate-500')}>{label}</p>
        {icon && (
          <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full border [&>svg]:size-[15px]',
            solid ? 'border-current/25' : cn('border-line', accents[accent]))}>{icon}</span>
        )}
      </div>
      <p className={cn('tabular mt-auto pt-3 text-[26px] font-medium leading-none tracking-[-0.035em] sm:text-[30px]',
        !solid && tone === 'positive' && 'text-leaf', !solid && tone === 'warning' && 'text-[#c98400]',
        !solid && tone === 'negative' && 'text-coral', !solid && tone === 'brand' && 'text-brand-600', !solid && tone === 'default' && 'text-navy')}>
        {value}
      </p>
      {hint && <p className={cn('mt-2 truncate text-xs', solid ? 'opacity-80' : 'text-slate-500')}>{hint}</p>}
    </div>
  )
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'brand' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700', green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    amber: 'bg-amber-50 text-amber-700 ring-amber-600/20', red: 'bg-rose-50 text-rose-700 ring-rose-600/20',
    blue: 'bg-sky-50 text-sky-700 ring-sky-600/20', brand: 'bg-brand-50 text-brand-700 ring-brand-600/20',
  }
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ring-slate-500/10 whitespace-nowrap', tones[tone])}>{children}</span>
}

export function PaymentStatusBadge({ status }: { status: string }) {
  const tone = status === 'pago' ? 'green' : status === 'parcial' ? 'blue' : status === 'estornado' ? 'red' : 'amber'
  return <Badge tone={tone}>{paymentStatusLabel[status] ?? status}</Badge>
}
export function SaleStatusBadge({ status }: { status: string }) {
  return status === 'cancelada' ? <Badge tone="red">Cancelada</Badge> : <Badge tone="slate">Ativa</Badge>
}

// ---------- Tabela ----------
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full min-w-max text-left text-sm">{children}</table>
    </div>
  )
}
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <th className={cn('border-b border-line px-4 py-3 text-[11px] font-medium uppercase tracking-[0.08em] text-slate-400 first:pl-6 last:pr-6', className)}>{children}</th>
}
export function Td({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) {
  return <td colSpan={colSpan} className={cn('border-b border-line/60 px-4 py-3.5 align-middle first:pl-6 last:pr-6', className)}>{children}</td>
}

// ---------- Estados ----------
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-brand-600', className)} />
}
export function FullPageSpinner() {
  return <div className="flex h-full min-h-60 items-center justify-center"><Spinner className="size-7" /></div>
}
export function EmptyState({ title, description, action, art }: { title: string; description?: string; action?: ReactNode; art?: LottieName }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {art
        ? <Lottie name={art} className="mb-2 size-40" />
        : <div className="mb-3 flex size-12 items-center justify-center rounded-full border border-line bg-white"><img src={LOGO_MARK} alt="" className="size-8 opacity-80" /></div>}
      <p className="text-sm font-semibold text-navy">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
export function ErrorBox({ error }: { error: string }) {
  return <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
}

// ---------- Modal ----------
export function Modal({ open, onOpenChange, title, description, children, wide }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-navy/40 backdrop-blur-sm" />
        <Dialog.Content
          className={cn('fixed inset-x-0 bottom-0 z-50 max-h-[92vh] overflow-y-auto rounded-t-[28px] bg-surface p-5 shadow-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[28px] sm:p-7',
            wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-xl font-medium tracking-tight text-navy">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-1 text-sm text-slate-500">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{title}</Dialog.Description>}
            </div>
            <Dialog.Close className="flex size-8 items-center justify-center rounded-full border border-line text-slate-500 hover:bg-white hover:text-navy" aria-label="Fechar"><X className="size-4" /></Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
