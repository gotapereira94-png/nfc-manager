import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { useAuth } from '@/auth/AuthProvider'
import { RequireAdmin, RequireAuth } from '@/auth/Guards'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { StockPage } from '@/features/stock/StockPage'
import { NewSalePage } from '@/features/sales/NewSalePage'
import { SalesListPage } from '@/features/sales/SalesListPage'
import { SaleDetailPage } from '@/features/sales/SaleDetailPage'
import { PerformancePage } from '@/features/performance/PerformancePage'
import { AccountPage } from '@/features/account/AccountPage'
import { FullPageSpinner } from '@/components/ui'

const ProductsPage = lazy(() => import('@/features/products/ProductsPage').then((m) => ({ default: m.ProductsPage })))
const InventoryPage = lazy(() => import('@/features/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })))
const SellersPage = lazy(() => import('@/features/sellers/SellersPage').then((m) => ({ default: m.SellersPage })))
const RankingPage = lazy(() => import('@/features/performance/RankingPage').then((m) => ({ default: m.RankingPage })))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const FinancePage = lazy(() => import('@/features/finance/FinancePage').then((m) => ({ default: m.FinancePage })))
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const SellerStockPage = lazy(() => import('@/features/sellers/SellerStockPage').then((m) => ({ default: m.SellerStockPage })))
const AuditPage = lazy(() => import('@/features/audit/AuditPage').then((m) => ({ default: m.AuditPage })))

function Home() {
  const { isAdmin } = useAuth()
  return isAdmin ? <DashboardPage /> : <PerformancePage />
}

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route index element={<Home />} />
            <Route path="vendas/nova" element={<NewSalePage />} />
            <Route path="vendas" element={<SalesListPage />} />
            <Route path="vendas/:id" element={<SaleDetailPage />} />
            <Route path="estoque" element={<StockPage />} />
            <Route path="conta" element={<AccountPage />} />
            <Route path="estoque-vendedores" element={<SellerStockPage />} />
            <Route element={<RequireAdmin />}>
              <Route path="produtos" element={<ProductsPage />} />
              <Route path="inventario" element={<InventoryPage />} />
              <Route path="vendedores" element={<SellersPage />} />
              <Route path="vendedores/:id" element={<PerformancePage />} />
              <Route path="ranking" element={<RankingPage />} />
              <Route path="financeiro" element={<FinancePage />} />
              <Route path="relatorios" element={<ReportsPage />} />
              <Route path="auditoria" element={<AuditPage />} />
              <Route path="configuracoes" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
