import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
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
        <Tooltip content={<TooltipBox labelFormat={monthLabel} />} cursor={{ fill: '#f1f5f9' }} />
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
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-[210px] w-[210px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={colored} dataKey="value" nameKey="name" innerRadius={62} outerRadius={98} paddingAngle={colored.length > 1 ? 2 : 0} stroke="none" isAnimationActive={false}>
              {colored.map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const p = payload[0]
              return (
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                  <p className="font-medium text-slate-700">{p.name}</p>
                  <p className="tabular text-slate-600">{Number(p.value).toLocaleString('pt-BR')} {unit} · {pct(Number(p.value))}</p>
                </div>
              )
            }} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="tabular text-xl font-extrabold text-navy">{total.toLocaleString('pt-BR')}</span>
          <span className="text-xs text-slate-500">{unit} no total</span>
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {colored.map((d) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: d.color }} />
            <span className="min-w-0 flex-1 truncate text-slate-700">{d.name}</span>
            <span className="tabular text-xs text-slate-500">{d.value.toLocaleString('pt-BR')} {unit}</span>
            <span className="tabular w-14 text-right font-semibold text-navy">{pct(d.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
