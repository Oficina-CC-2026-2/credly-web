import { useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { userFacingError } from '../../sprint3/error-message'
import type { UserAdminService } from '../services/user-admin-service'
import { managedRoleLabels, managedRoles, type ManagedRole, type UserInviteResult } from '../types'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type InviteUserFormProps = {
  service: UserAdminService
  onInvited: (result: UserInviteResult) => void
}

export function InviteUserForm({ service, onInvited }: InviteUserFormProps) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<ManagedRole>('colaborador')
  const [emailError, setEmailError] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [sending, setSending] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    setError(''); setSuccess('')
    const normalized = email.trim().toLowerCase()
    if (!emailPattern.test(normalized)) {
      setEmailError('Informe um e-mail corporativo válido.')
      return
    }
    setEmailError('')
    setSending(true)
    try {
      const result = await service.inviteUser({ email: normalized, role })
      setSuccess(`Convite enviado para ${result.email}. A conta é criada quando a pessoa aceitar o convite.`)
      setEmail('')
      onInvited(result)
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="settings-card" aria-labelledby="invite-user-title">
      <p className="section-eyebrow">Convites</p>
      <h2 id="invite-user-title">Convidar usuário</h2>
      <form className="invite-form invite-form--users" onSubmit={(event) => void submit(event)} noValidate>
        <div className="field-group">
          <label htmlFor="user-invite-email">E-mail corporativo</label>
          <input
            id="user-invite-email"
            type="email"
            value={email}
            onChange={(event) => { setEmail(event.target.value); setEmailError('') }}
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? 'user-invite-email-error' : undefined}
            disabled={sending}
          />
          {emailError ? <p id="user-invite-email-error" className="field-error" role="alert">{emailError}</p> : null}
        </div>
        <div className="field-group">
          <label htmlFor="user-invite-role">Perfil</label>
          <select id="user-invite-role" value={role} onChange={(event) => setRole(event.target.value as ManagedRole)} disabled={sending}>
            {managedRoles.map((item) => <option key={item} value={item}>{managedRoleLabels[item]}</option>)}
          </select>
        </div>
        <Button type="submit" loading={sending}>Enviar convite</Button>
      </form>
      <FeedbackMessage tone="success">{success}</FeedbackMessage>
      <FeedbackMessage tone="error">{error}</FeedbackMessage>
    </section>
  )
}
