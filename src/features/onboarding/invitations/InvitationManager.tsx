import { useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { userFacingError } from '../../sprint3/error-message'
import { invitationService, type InvitationService } from './invitation-service'
import type { Invitation, InvitationInput, InviteRole } from './types'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function InvitationManager({ service = invitationService }: { service?: InvitationService }) {
  const [drafts, setDrafts] = useState<Invitation[]>([])
  const [form, setForm] = useState<InvitationInput>({ name: '', email: '', role: 'colaborador' })
  const [errors, setErrors] = useState<Partial<Record<keyof InvitationInput, string>>>({})
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState('')

  function add(event: FormEvent) {
    event.preventDefault()
    const nextErrors: typeof errors = {}
    const name = form.name.trim().replace(/\s+/g, ' ')
    const email = form.email.trim().toLowerCase()
    if (name.length < 2) nextErrors.name = 'Informe o nome completo.'
    if (!emailPattern.test(email)) nextErrors.email = 'Informe um e-mail corporativo válido.'
    if (drafts.some((item) => item.email === email)) nextErrors.email = 'Este e-mail já está na lista.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    setDrafts((items) => [...items, { ...form, name, email, id: crypto.randomUUID(), status: 'pending' }])
    setForm({ name: '', email: '', role: 'colaborador' }); setFeedback('Convite adicionado à lista. Revise antes de enviar.')
  }

  async function sendAll() {
    const pending = drafts.filter((item) => item.status !== 'sent')
    if (!pending.length) return
    setSending(true); setFeedback('')
    const results = await Promise.all(pending.map(async (draft) => {
      try { return await service.invite({ name: draft.name, email: draft.email, role: draft.role }) }
      catch (reason) { return { ...draft, status: 'error' as const, error: userFacingError(reason) } }
    }))
    setDrafts((items) => items.map((item) => results.find((result) => result.email === item.email) ?? item))
    setFeedback(results.every((item) => item.status === 'sent') ? 'Convites enviados com sucesso.' : 'Alguns convites não foram enviados. Tente novamente.')
    setSending(false)
  }

  return (
    <section className="embedded-manager" aria-labelledby="invitation-title">
      <h3 id="invitation-title">Convidar usuários</h3>
      <p>Os convites podem ser ignorados e enviados posteriormente.</p>
      <form className="invite-form" onSubmit={add} noValidate>
        <div className="field-group"><label htmlFor="invite-name">Nome</label><input id="invite-name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} aria-invalid={Boolean(errors.name)} />{errors.name ? <p className="field-error" role="alert">{errors.name}</p> : null}</div>
        <div className="field-group"><label htmlFor="invite-email">E-mail corporativo</label><input id="invite-email" type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} aria-invalid={Boolean(errors.email)} />{errors.email ? <p className="field-error" role="alert">{errors.email}</p> : null}</div>
        <div className="field-group"><label htmlFor="invite-role">Perfil</label><select id="invite-role" value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as InviteRole }))}><option value="colaborador">Colaborador</option><option value="financeiro">Financeiro</option><option value="admin">Admin</option></select></div>
        <Button type="submit">Adicionar à lista</Button>
      </form>
      <FeedbackMessage tone={feedback.includes('não') ? 'error' : 'success'}>{feedback}</FeedbackMessage>
      {drafts.length === 0 ? <div className="empty-state" role="status"><strong>Nenhum convite preparado</strong><p>Você pode pular esta etapa.</p></div> : <ul className="invite-list">{drafts.map((draft) => <li key={draft.id}><div><strong>{draft.name}</strong><span>{draft.email} · {draft.role}</span>{draft.error ? <small className="field-error">{draft.error}</small> : null}</div><span className={`status-badge status-badge--${draft.status}`}>{draft.status === 'pending' ? 'Pendente' : draft.status === 'sent' ? 'Enviado' : 'Erro'}</span>{draft.status !== 'sent' ? <Button type="button" variant="secondary" disabled={sending} onClick={() => setDrafts((items) => items.filter((item) => item.id !== draft.id))}>Remover</Button> : null}</li>)}</ul>}
      <div className="form-actions"><Button type="button" loading={sending} disabled={!drafts.some((item) => item.status !== 'sent')} onClick={() => void sendAll()}>Enviar convites</Button></div>
    </section>
  )
}
