import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { supabase } from '@/lib/supabase'
import { errorMessage } from '@/lib/errors'
import { Button, Card, ErrorBox, Field, Input, PageHeader } from '@/components/ui'

export function AccountPage() {
  const { profile } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault(); setError('')
    if (password.length < 8) return setError('A senha deve ter ao menos 8 caracteres.')
    if (password !== confirm) return setError('As senhas não conferem.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    setPassword(''); setConfirm('')
    toast.success('Senha alterada')
  }

  return (
    <>
      <PageHeader title="Minha conta" subtitle={`${profile?.full_name} · ${profile?.email ?? ''}`} />
      <Card className="max-w-md p-5">
        <form onSubmit={submit} className="space-y-4">
          <h3 className="text-sm font-semibold">Alterar senha</h3>
          {error && <ErrorBox error={error} />}
          <Field label="Nova senha"><Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <Field label="Confirmar nova senha"><Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
          <Button type="submit" loading={busy}>Salvar nova senha</Button>
        </form>
      </Card>
    </>
  )
}
