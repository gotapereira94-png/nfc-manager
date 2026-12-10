import { lazy, Suspense, type ComponentProps } from 'react'
import { Spinner } from './ui'

// Os gráficos (Recharts) são carregados sob demanda, para o app abrir rápido no celular.
const Daily = lazy(() => import('./charts').then((m) => ({ default: m.DailyRevenueChart })))
const Monthly = lazy(() => import('./charts').then((m) => ({ default: m.MonthlyRevenueChart })))
const Donut = lazy(() => import('./charts').then((m) => ({ default: m.ShareDonut })))
const Bars = lazy(() => import('./charts').then((m) => ({ default: m.HorizontalBars })))

const Fallback = ({ h }: { h: number }) => <div className="flex items-center justify-center" style={{ height: h }}><Spinner /></div>

export function DailyRevenueChart(props: ComponentProps<typeof Daily>) {
  return <Suspense fallback={<Fallback h={260} />}><Daily {...props} /></Suspense>
}
export function HorizontalBars(props: ComponentProps<typeof Bars>) {
  return <Suspense fallback={<Fallback h={160} />}><Bars {...props} /></Suspense>
}
export function MonthlyRevenueChart(props: ComponentProps<typeof Monthly>) {
  return <Suspense fallback={<Fallback h={260} />}><Monthly {...props} /></Suspense>
}
export function ShareDonut(props: ComponentProps<typeof Donut>) {
  return <Suspense fallback={<Fallback h={210} />}><Donut {...props} /></Suspense>
}
