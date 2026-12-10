import * as Dialog from '@radix-ui/react-dialog'
import { Loader2, X } from 'lucide-react'
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
import { paymentStatusLabel } from '@/lib/format'
import { LOGO_MARK } from '@/lib/assets'

// ---------- Botão ----------
type Variant = 'primary' | 'outline' | 'ghost' | 'danger' | 'subtle'
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm shadow-brand-600/25',
  outline: 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 shadow-sm',
  ghost: 'text-slate-600 hover:bg-slate-100',
  danger: 'bg-coral text-white hover:bg-[#c92a1c] shadow-sm',
  subtle: 'bg-brand-50 text-brand-700 hover:bg-brand-100',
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
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all active:scale-[.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        size === 'sm' && 'h-8 px-3 text-sm',
        size === 'md' && 'h-10 px-4 text-sm',
        size === 'lg' && 'h-12 px-6 text-base',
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
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] text-navy shadow-xs placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 disabled:bg-slate-100'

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
      <span className="text-sm font-semibold text-navy">{label}</span>
      {children}
      {error ? <span className="block text-xs text-rose-600">{error}</span> : hint ? <span className="block text-xs text-slate-500">{hint}</span> : null}
    </label>
  )
}

// ---------- Estrutura ----------
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-2xl border border-slate-200/70 bg-white shadow-card', className)}>{children}</div>
}
export function CardHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div>
        <h3 className="text-[15px] font-bold text-navy">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="fade-in mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-navy sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export type Accent = 'blue' | 'green' | 'yellow' | 'red' | 'navy'
const accents: Record<Accent, string> = {
  blue: 'bg-brand-50 text-brand-600', green: 'bg-emerald-50 text-leaf', yellow: 'bg-amber-50 text-sun',
  red: 'bg-rose-50 text-coral', navy: 'bg-slate-100 text-navy',
}
export function StatCard({ label, value, hint, tone = 'default', icon, accent = 'blue' }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'positive' | 'warning' | 'negative' | 'brand'; icon?: ReactNode; accent?: Accent }) {
  return (
    <Card className="fade-in p-4 transition-shadow hover:shadow-md sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-semibold text-slate-500">{label}</p>
        {icon && <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl [&>svg]:size-[18px]', accents[accent])}>{icon}</span>}
      </div>
      <p className={cn('tabular mt-1.5 text-[22px] font-extrabold tracking-tight sm:text-2xl',
        tone === 'positive' && 'text-leaf', tone === 'warning' && 'text-[#c98400]',
        tone === 'negative' && 'text-coral', tone === 'brand' && 'text-brand-600', tone === 'default' && 'text-navy')}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </Card>
  )
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'brand' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700', green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    amber: 'bg-amber-50 text-amber-700 ring-amber-600/20', red: 'bg-rose-50 text-rose-700 ring-rose-600/20',
    blue: 'bg-sky-50 text-sky-700 ring-sky-600/20', brand: 'bg-brand-50 text-brand-700 ring-brand-600/20',
  }
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ring-slate-500/10 whitespace-nowrap', tones[tone])}>{children}</span>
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
  return <th className={cn('border-b border-slate-100 bg-slate-50/70 px-4 py-3 text-xs font-semibold text-slate-500 first:pl-6 last:pr-6', className)}>{children}</th>
}
export function Td({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) {
  return <td colSpan={colSpan} className={cn('border-b border-slate-100 px-4 py-3.5 align-middle first:pl-6 last:pr-6', className)}>{children}</td>
}

// ---------- Estados ----------
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-brand-600', className)} />
}
export function FullPageSpinner() {
  return <div className="flex h-full min-h-60 items-center justify-center"><Spinner className="size-7" /></div>
}
export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-brand-50"><img src={LOGO_MARK} alt="" className="size-8 opacity-80" /></div>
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
          className={cn('fixed inset-x-0 bottom-0 z-50 max-h-[92vh] overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-7',
            wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-bold text-navy">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-1 text-sm text-slate-500">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{title}</Dialog.Description>}
            </div>
            <Dialog.Close className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Fechar"><X className="size-5" /></Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
