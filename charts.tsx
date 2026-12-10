import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money, shortDay } from '@/lib/format'
import type { DailyPoint } from '@/lib/types'

// Cores da marca STARTAP, validadas para daltonismo e contraste: azul (faturamento) e verde (lucro)
export const SERIES = { revenue: '#1a6ee8', profit: '#1e9e3a' }
const AXIS = { stroke: '#94a3b8', fontSize: 11 }
const GRID = '#e2e8f0'

const compactMoney = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${v.toLocaleString('pt-BR')}`

function TooltipBox({ active, payload, label, labelFormat }: {
  active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; labelFormat?: (l: string) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-slate-700">{labelFormat ? labelFormat(String(label)) : label}</p>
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
        <Tooltip content={<TooltipBox />} cursor={{ fill: '#f1f5f9' }} />
        <Bar dataKey="value" name={label} fill={SERIES.revenue} radius={[0, 6, 6, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  )
}
