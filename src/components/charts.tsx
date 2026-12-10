import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money, shortDay } from '@/lib/format'
import type { DailyPoint } from '@/lib/types'

// Cores da marca STARTAP, validadas para daltonismo e contraste: azul (faturamento) e verde (lucro)
export const SERIES = { revenue: '#1a6ee8', profit: '#1e9e3a' }
const AXIS = { stroke: '#94a3b8', fontSize: 11 }
const GRID = 'var(--color-line)'

const compactMoney = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${v.toLocaleString('pt-BR')}`

function TooltipBox({ active, payload, label, labelFormat }: {
  active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; labelFormat?: (l: string) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-2xl border border-white/70 bg-surface px-3.5 py-2.5 text-xs shadow-lg">
      <p className="mb-1 font-medium text-navy">{labelFormat ? labelFormat(String(label)) : label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-slate-600">
          <span className="inline-block size-2 rounded-full" style={{ background: p.color }} />
          {p.name}: <span className="tabular font-semibold text-slate-800">{money(p.value)}</span>
        </p>
      ))}
    </div>
  )
}

/** Evolução diária de faturamento (e lucro bruto, quando disponível) — um único eixo em R$ */
export function DailyRevenueChart({ data, showProfit }: { data: DailyPoint[]; showProfit?: boolean }) {
  const rows = data.map((d) => ({ ...d, revenue: Number(d.revenue), gross_profit: Number(d.gross_profit ?? 0) }))
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tickFormatter={shortDay} tick={AXIS} axisLine={false} tickLine={false} minTickGap={16} />
        <YAxis tickFormatter={compactMoney} tick={AXIS} axisLine={false} tickLine={false} width={78} />
        <Tooltip content={<TooltipBox labelFormat={shortDay} />} cursor={{ stroke: '#cbd5e1' }} />
        {showProfit && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: '#475569' }}>{v}</span>} />}
        <Line type="linear" dataKey="revenue" name="Faturamento" stroke={SERIES.revenue} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
        {showProfit && <Line type="linear" dataKey="gross_profit" name="Lucro bruto" stroke={SERIES.profit} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />}
      </LineChart>
    </ResponsiveContainer>
  )
}

/** Comparação horizontal de valores (ex.: faturamento por vendedor) */
export function HorizontalBars({ data, label = 'Faturamento' }: { data: { name: string; value: number }[]; label?: string }) {
  const rows = data.map((d) => ({ ...d, value: Number(d.value) }))
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, rows.length * 40 + 20)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barCategoryGap={8}>
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" tickFormatter={compactMoney} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" tick={{ ...AXIS, fill: '#334155' }} axisLine={false} tickLine={false} width={110} />
        <Tooltip content={<TooltipBox />} cursor={{ fill: 'var(--color-line)', opacity: 0.5, radius: 8 } as object} />
        <Bar dataKey="value" name={label} fill={SERIES.revenue} radius={[0, 6, 6, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export interface MonthPoint { month: string; revenue: number; gross_profit: number; sales_count: number }
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const monthLabel = (ym: string) => { const [y, m] = ym.split('-'); return `${MONTHS[Number(m) - 1]}/${y.slice(2)}` }

/** Faturamento e lucro bruto por mês — barras lado a lado, um único eixo em R$ */
export function MonthlyRevenueChart({ data }: { data: MonthPoint[] }) {
  const rows = data.map((d) => ({ ...d, revenue: Number(d.revenue), gross_profit: Number(d.gross_profit) }))
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="month" tickFormatter={monthLabel} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={compactMoney} tick={AXIS} axisLine={false} tickLine={false} width={78} />
        <Tooltip content={<TooltipBox labelFormat={monthLabel} />} cursor={{ fill: 'var(--color-line)', opacity: 0.5, radius: 8 } as object} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: '#475569' }}>{v}</span>} />
        <Bar dataKey="revenue" name="Faturamento" fill={SERIES.revenue} radius={[6, 6, 0, 0]} maxBarSize={28} />
        <Bar dataKey="gross_profit" name="Lucro bruto" fill={SERIES.profit} radius={[6, 6, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  )
}

// Escritório em cinza; cada pessoa com uma cor da marca
const DONUT_COLORS = ['#1a6ee8', '#1e9e3a', '#f5a700', '#e63323', '#7c3aed', '#0891b2', '#db2777', '#65a30d']
export const OFFICE_COLOR = '#94a3b8'

/** Rosca (argola) com a participação de cada parte no total */
export function ShareDonut({ data, unit = 'un.' }: { data: { name: string; value: number; color?: string }[]; unit?: string }) {
  const rows = data.filter((d) => d.value > 0)
  const total = rows.reduce((t, d) => t + d.value, 0)
  let k = 0
  const colored = rows.map((d) => ({ ...d, color: d.color ?? DONUT_COLORS[k++ % DONUT_COLORS.length] }))
  const pct = (v: number) => total ? `${((v / total) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '0%'
  const [active, setActive] = useState<string | null>(null)
  const focus = colored.find((d) => d.name === active)
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
      <div className="relative size-[220px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            {/* Trilho de fundo */}
            <Pie data={[{ v: 1 }]} dataKey="v" innerRadius={84} outerRadius={100} fill="var(--color-line)" stroke="none" isAnimationActive={false} />
            <Pie data={colored} dataKey="value" nameKey="name" innerRadius={84} outerRadius={100} startAngle={90} endAngle={-270}
              paddingAngle={colored.length > 1 ? 3 : 0} cornerRadius={8} stroke="none" isAnimationActive={false}
              onMouseEnter={(_, i) => setActive(colored[i]?.name ?? null)} onMouseLeave={() => setActive(null)}>
              {colored.map((d) => <Cell key={d.name} fill={d.color} opacity={active && active !== d.name ? 0.25 : 1} style={{ outline: 'none', transition: 'opacity .15s' }} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs font-medium text-slate-500">{focus ? focus.name : 'Total'}</span>
          <span className="tabular mt-1 text-[38px] font-medium leading-none tracking-[-0.04em] text-navy">
            {(focus ? focus.value : total).toLocaleString('pt-BR')}
          </span>
          <span className="mt-1.5 text-xs text-slate-500">{focus ? `${pct(focus.value)} do total` : `${unit === 'un.' ? 'unidades' : unit}`}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1">
        {colored.map((d) => (
          <li key={d.name} onMouseEnter={() => setActive(d.name)} onMouseLeave={() => setActive(null)}
            className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors ${active === d.name ? 'bg-white' : ''}`}>
            <span className="h-7 w-1.5 shrink-0 rounded-full" style={{ background: d.color }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-navy">{d.name}</span>
              <span className="tabular block text-xs text-slate-500">{d.value.toLocaleString('pt-BR')} {unit}</span>
            </span>
            <span className="tabular text-[17px] font-medium tracking-tight text-navy">{pct(d.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
