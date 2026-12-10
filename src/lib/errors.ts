/** Mensagem amigável a partir de erros do Supabase/PostgREST */
export function errorMessage(err: unknown): string {
  if (!err) return 'Erro desconhecido'
  const e = err as { message?: string; code?: string; details?: string }
  const msg = e.message ?? String(err)
  if (e.code === '23505') return 'Já existe um registro com esse valor (ex.: SKU duplicado).'
  if (e.code === '42501' && !/Acesso negado/.test(msg)) return 'Você não tem permissão para esta ação.'
  if (/Failed to fetch/i.test(msg)) return 'Sem conexão com o servidor. Verifique sua internet.'
  if (/Invalid login credentials/i.test(msg)) return 'E-mail ou senha inválidos.'
  return msg
}
