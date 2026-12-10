import { lazy, Suspense, type ComponentProps } from 'react'
import { Spinner } from './ui'

// Os gráficos (Recharts) são carregados sob demanda, para o app abrir rápido no celular.
const Daily = lazy(() => import('./charts').then((m) => ({ default: m.DailyRevenueChart })))
const Bars = lazy(() => import('./charts').then((m) => ({ default: m.HorizontalBars })))

const Fallback = ({ h }: { h: number }) => <div className="flex items-center justify-center" style={{ height: h }}><Spinner /></div>

export function DailyRevenueChart(props: ComponentProps<typeof Daily>) {
  return <Suspense fallback={<Fallback h={260} />}><Daily {...props} /></Suspense>
}
export function HorizontalBars(props: ComponentProps<typeof Bars>) {
  return <Suspense fallback={<Fallback h={160} />}><Bars {...props} /></Suspense>
}
