import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './AuthProvider'
import { FullPageSpinner } from '@/components/ui'
import { Button } from '@/components/ui'

export function RequireAuth() {
  const { session, profile, loading, signOut } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpinner />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!profile) return <FullPageSpinner />
  if (!profile.active) {
    return (
      <div className="flex min-h-full items-center justify-center p-6">
        <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold">Acesso desativado</h1>
          <p className="mt-2 text-sm text-slate-600">Seu usuário está inativo. Fale com o administrador.</p>
          <Button className="mt-4" variant="outline" onClick={() => void signOut()}>Sair</Button>
        </div>
      </div>
    )
  }
  return <Outlet />
}

export function RequireAdmin() {
  const { isAdmin } = useAuth()
  return isAdmin ? <Outlet /> : <Navigate to="/" replace />
}
