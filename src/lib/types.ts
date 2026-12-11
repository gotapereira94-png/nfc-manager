export type UserRole = 'admin' | 'vendedor'
export type SaleChannel = 'online' | 'presencial'
export type PaymentMethod = 'pix' | 'dinheiro' | 'cartao_credito' | 'cartao_debito' | 'outros'
export type PaymentStatus = 'pendente' | 'pago' | 'parcial' | 'estornado'
export type SaleStatus = 'ativa' | 'cancelada'
export type MovementType =
  | 'inventario_inicial' | 'entrada' | 'saida' | 'venda' | 'cancelamento_venda' | 'ajuste' | 'perda' | 'avaria'

export const PAYMENT_METHODS: PaymentMethod[] = ['pix', 'dinheiro']

export interface Profile {
  id: string
  full_name: string
  email: string | null
  phone: string | null
  role: UserRole
  active: boolean
  created_at: string
}

export interface Category {
  id: string
  name: string
  default_unit_cost: number
  default_sale_price: number
  active: boolean
}

export interface Product {
  id: string
  name: string
  model: string
  sku: string
  category_id: string
  description: string | null
  photo_path: string | null
  sale_price: number
  stock_qty: number
  min_stock: number
  active: boolean
  created_at: string
  updated_at: string
  categories?: { name: string } | null
}

export interface Sale {
  id: string
  sale_number: number
  seller_id: string
  customer_name: string | null
  channel: SaleChannel
  payment_method: PaymentMethod
  payment_status: PaymentStatus
  status: SaleStatus
  subtotal: number
  discount_total: number
  total: number
  commission_pct: number
  commission_amount: number
  notes: string | null
  created_at: string
  cancel_reason: string | null
  cancelled_at: string | null
  cancelled_by: string | null
  seller?: { full_name: string } | null
}

export interface SaleItem {
  id: string
  sale_id: string
  product_id: string
  product_name: string
  product_model: string
  product_sku: string
  quantity: number
  unit_price: number
  discount: number
  line_total: number
}

export interface Payment {
  id: string
  sale_id: string
  kind: 'recebimento' | 'estorno'
  method: PaymentMethod
  amount: number
  fee_amount: number
  net_amount: number
  paid_at: string
  notes: string | null
  refers_to: string | null
}

export interface StockMovement {
  id: string
  product_id: string
  type: MovementType
  quantity: number
  balance_after: number
  unit_cost_snapshot: number | null
  reason: string
  sale_id: string | null
  created_by: string
  created_at: string
  products?: { name: string; model: string; sku: string } | null
  author?: { full_name: string } | null
}

export interface PeriodFinancials {
  sales_count: number
  units_sold: number
  revenue: number
  gross_sales: number
  discounts: number
  commissions?: number
  avg_ticket: number
  received: number
  pending_of_period_sales: number
  cogs?: number
  gross_profit?: number
  fees?: number
  received_net?: number
  expenses?: number
  net_profit?: number
}

export interface DailyPoint { date: string; revenue: number; gross_profit?: number; sales_count: number }

export interface DashboardSummary {
  from: string
  to: string
  stock: { units: number; cost_value: number; potential_value: number; active_products: number; products_without_cost: number }
  low_stock: { id: string; name: string; model: string; sku: string; stock_qty: number; min_stock: number }[]
  today: PeriodFinancials
  week: PeriodFinancials
  month: PeriodFinancials
  period: PeriodFinancials
  pending_total: number
  daily: DailyPoint[]
  top_products: { product_id: string; name: string; model: string; units: number; revenue: number }[]
  top_sellers: { seller_id: string; name: string; sales_count: number; revenue: number; gross_profit: number }[]
  recent_sales: { id: string; sale_number: number; created_at: string; total: number; status: SaleStatus; payment_status: PaymentStatus; channel: SaleChannel; customer_name: string | null; seller_name: string }[]
}

export interface SellerSummary {
  seller_id: string
  seller_name: string
  from: string
  to: string
  today: PeriodFinancials
  week: PeriodFinancials
  month: PeriodFinancials
  period: PeriodFinancials
  daily: DailyPoint[]
  top_products: { name: string; model: string; units: number; revenue: number }[]
}

export interface SellerRankingRow {
  seller_id: string
  seller_name: string
  active: boolean
  sales_count: number
  units_sold: number
  revenue: number
  avg_ticket: number
  gross_profit: number
  received: number
}
