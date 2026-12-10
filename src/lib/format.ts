import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const num = new Intl.NumberFormat('pt-BR')

export const money = (v: number | string | null | undefined) => brl.format(Number(v ?? 0))
export const int = (v: number | string | null | undefined) => num.format(Number(v ?? 0))
export const pct = (v: number) => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

export const dateTime = (iso: string | null | undefined) =>
  iso ? format(parseISO(iso), "dd/MM/yyyy HH:mm", { locale: ptBR }) : '—'
export const dateOnly = (iso: string | null | undefined) =>
  iso ? format(parseISO(iso), 'dd/MM/yyyy', { locale: ptBR }) : '—'
export const shortDay = (iso: string) => format(parseISO(iso), 'dd/MM', { locale: ptBR })

/** Data local (America/Sao_Paulo no navegador do usuário) no formato yyyy-MM-dd */
export const isoDate = (d: Date) => format(d, 'yyyy-MM-dd')

export const paymentMethodLabel: Record<string, string> = {
  pix: 'Pix', dinheiro: 'Dinheiro', cartao_credito: 'Cartão de crédito', cartao_debito: 'Cartão de débito', outros: 'Outros',
}
export const channelLabel: Record<string, string> = { online: 'Online', presencial: 'Presencial' }
export const paymentStatusLabel: Record<string, string> = {
  pendente: 'Pendente', pago: 'Pago', parcial: 'Parcial', estornado: 'Estornado',
}
export const movementLabel: Record<string, string> = {
  inventario_inicial: 'Inventário inicial', entrada: 'Entrada', saida: 'Saída', venda: 'Venda',
  cancelamento_venda: 'Cancelamento de venda', ajuste: 'Ajuste', perda: 'Perda', avaria: 'Avaria',
}

/** Converte "12,50" ou "12.50" em número */
export const parseMoney = (s: string) => {
  const clean = s.trim().replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')
  const n = Number(clean)
  return Number.isFinite(n) ? n : NaN
}
