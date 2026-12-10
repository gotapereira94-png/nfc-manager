import { useState } from 'react'
import { isoDate } from '@/lib/format'
import { Input, Select } from './ui'

export type PeriodPreset = 'today' | '7d' | '30d' | 'month' | 'lastMonth' | 'year' | 'custom'

function range(preset: PeriodPreset): { from: string; to: string } {
  const now = new Date()
  const today = isoDate(now)
  const daysAgo = (n: number) => isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n))
  switch (preset) {
    case 'today': return { from: today, to: today }
    case '7d': return { from: daysAgo(6), to: today }
    case '30d': return { from: daysAgo(29), to: today }
    case 'lastMonth': return { from: isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: isoDate(new Date(now.getFullYear(), now.getMonth(), 0)) }
    case 'year': return { from: isoDate(new Date(now.getFullYear(), 0, 1)), to: today }
    default: return { from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: today }
  }
}

export function usePeriod(initial: PeriodPreset = 'month') {
  const [preset, setPresetState] = useState<PeriodPreset>(initial)
  const [{ from, to }, setRange] = useState(range(initial))
  return {
    preset, from, to,
    setPreset(p: PeriodPreset) { setPresetState(p); if (p !== 'custom') setRange(range(p)) },
    setFrom(v: string) { setPresetState('custom'); setRange((r) => ({ ...r, from: v })) },
    setTo(v: string) { setPresetState('custom'); setRange((r) => ({ ...r, to: v })) },
  }
}

export function PeriodPicker({ preset, from, to, setPreset, setFrom, setTo }: ReturnType<typeof usePeriod>) {
  return (
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
      <Select className="col-span-2 sm:w-40" value={preset} onChange={(e) => setPreset(e.target.value as PeriodPreset)} aria-label="Período">
        <option value="today">Hoje</option>
        <option value="7d">Últimos 7 dias</option>
        <option value="30d">Últimos 30 dias</option>
        <option value="month">Este mês</option>
        <option value="lastMonth">Mês passado</option>
        <option value="year">Este ano</option>
        <option value="custom">Personalizado</option>
      </Select>
      <Input type="date" className="sm:w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
      <Input type="date" className="sm:w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
    </div>
  )
}
