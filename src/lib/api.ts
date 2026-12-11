import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Category, Product, Profile } from './types'

/** Chama uma função RPC e lança o erro, se houver */
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const { data, error } = await supabase.from('categories').select('*').order('name')
      if (error) throw error
      return data as Category[]
    },
  })
}

export function useProducts(opts: { includeInactive?: boolean } = {}) {
  return useQuery({
    queryKey: ['products', opts.includeInactive ?? false],
    queryFn: async () => {
      let q = supabase.from('products').select('*, categories(name)').order('name')
      if (!opts.includeInactive) q = q.eq('active', true)
      const { data, error } = await q
      if (error) throw error
      return data as Product[]
    },
  })
}

/** Custos (somente admin consegue ler) */
export function useProductCosts(enabled: boolean) {
  return useQuery({
    queryKey: ['product_costs'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('product_costs').select('product_id, unit_cost')
      if (error) throw error
      return new Map((data ?? []).map((r) => [r.product_id as string, Number(r.unit_cost)]))
    },
  })
}

export function useProfiles(enabled = true) {
  return useQuery({
    queryKey: ['profiles'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('full_name')
      if (error) throw error
      return data as Profile[]
    },
  })
}

export async function photoUrl(path: string | null): Promise<string | null> {
  if (!path) return null
  const { data } = await supabase.storage.from('product-photos').createSignedUrl(path, 3600)
  return data?.signedUrl ?? null
}

/** Colunas de vendas liberadas para leitura direta (custos ficam no servidor) */
export const SALE_COLUMNS =
  'id, sale_number, seller_id, customer_name, channel, payment_method, payment_status, status, subtotal, discount_total, total, commission_pct, commission_amount, notes, created_at, cancel_reason, cancelled_at, cancelled_by, seller:profiles!sales_seller_id_fkey(full_name)'
export const SALE_ITEM_COLUMNS =
  'id, sale_id, product_id, product_name, product_model, product_sku, quantity, unit_price, discount, line_total'
