import { useState } from 'react'
import { isoDate } from '@/lib/format'
import { Input } from './ui'
import { cn } from '@/lib/utils'

// Início de "Tudo": antes da primeira venda do sistema.
export const ALL_FROM = '2026-01-01'

export type PeriodPreset = 'today' | '7d' | '30d' | 'month' | 'lastMonth' | 'year' | 'all' | 'custom'

function range(preset: PeriodPreset): { from: string; to: string } {
  const now = new Date()
  const today = isoDate(now)
  const daysAgo = (n: number) => isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n))
  switch (preset) {
    case 'today': return { from: today, to: today }
    case '7d': return { from: daysAgo(6), to: today }
    case '30d': return { from: daysAgo(29), to: today }
    case 'lastMonth': return { from: isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: isoDate(new Date(now.getFullYear(), now.getMonth(), 0)) }
    case 'all': return { from: ALL_FROM, to: today }
    case 'year': return { from: isoDate(new Date(now.getFullYear(), 0, 1)), to: today }
    default: return { from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: today }
  }
}

// Todas as telas abrem em "Tudo", para nenhuma venda sumir da vista.
export function usePeriod(_initial?: PeriodPreset) {
  const initial: PeriodPreset = 'all'
  const [preset, setPresetState] = useState<PeriodPreset>(initial)
  const [{ from, to }, setRange] = useState(range(initial))
  return {
    preset, from, to,
    setPreset(p: PeriodPreset) { setPresetState(p); if (p !== 'custom') setRange(range(p)) },
    setFrom(v: string) { setPresetState('custom'); setRange((r) => ({ ...r, from: v })) },
    setTo(v: string) { setPresetState('custom'); setRange((r) => ({ ...r, to: v })) },
  }
}

const presets: { value: PeriodPreset; label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: 'month', label: 'Este mês' },
  { value: 'lastMonth', label: 'Mês passado' },
  { value: 'year', label: 'Ano' },
  { value: 'all', label: 'Tudo' },
  { value: 'custom', label: 'Datas' },
]

export function PeriodPicker({ preset, from, to, setPreset, setFrom, setTo }: ReturnType<typeof usePeriod>) {
  return (
    <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
      <div role="radiogroup" aria-label="Período" className="flex gap-0.5 overflow-x-auto rounded-full border border-white/70 bg-surface p-1 shadow-card">
        {presets.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={preset === o.value} onClick={() => setPreset(o.value)}
            className={cn('whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors',
              preset === o.value ? 'bg-white text-navy shadow-sm' : 'text-slate-500 hover:text-navy')}>
            {o.label}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Input type="date" className="h-10 sm:w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
          <Input type="date" className="h-10 sm:w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
        </div>
      )}
    </div>
  )
}
