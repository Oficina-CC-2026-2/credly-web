import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { formatInstant } from '../../approvals/format'
import { userFacingError } from '../../sprint3/error-message'
import type { UserAdminService } from '../services/user-admin-service'
import { inviteStatusLabels, managedRoleLabels, type InviteEntry, type InviteStatus } from '../types'

const statusClass: Record<InviteStatus, string> = {
  pending: 'status-badge status-badge--pending',
  accepted: 'status-badge',
  expired: 'status-badge status-badge--error',
}

type InvitesListProps = {
  service: UserAdminService
  // Muda quando um convite novo é criado (convite individual ou CSV) para recarregar a lista.
  refreshKey: number
}

export function InvitesList({ service, refreshKey }: InvitesListProps) {
  const [invites, setInvites] = useState<InviteEntry[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [resendError, setResendError] = useState('')
  const [resending, setResending] = useState<ReadonlySet<string>>(new Set())

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setInvites(await service.listInvites())
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setLoading(false)
    }
  }, [service])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void load() }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [load, refreshKey])

  async function resend(invite: InviteEntry) {
    setResending((current) => new Set(current).add(invite.id))
    setSuccess(''); setResendError('')
    try {
      await service.resendInvite(invite.id)
      setSuccess(`Convite reenviado para ${invite.email}.`)
      await load()
    } catch (reason) {
      setResendError(userFacingError(reason))
    } finally {
      setResending((current) => {
        const next = new Set(current)
        next.delete(invite.id)
        return next
      })
    }
  }

  return (
    <section className="settings-card" aria-labelledby="invites-title">
      <div className="section-heading">
        <div>
          <p className="section-eyebrow">Acompanhamento</p>
          <h2 id="invites-title">Convites enviados</h2>
        </div>
        <Button type="button" variant="secondary" onClick={() => void load()} disabled={loading}>Atualizar</Button>
      </div>
      <FeedbackMessage tone="success">{success}</FeedbackMessage>
      <FeedbackMessage tone="error">{resendError}</FeedbackMessage>
      {error ? (
        <div className="inline-error" role="alert">
          <p>{error}</p>
          <Button type="button" variant="secondary" onClick={() => void load()}>Tentar novamente</Button>
        </div>
      ) : loading && !invites ? (
        <div className="panel-state" aria-busy="true"><p role="status">Carregando convites…</p></div>
      ) : invites && invites.length === 0 ? (
        <div className="empty-state" role="status"><strong>Nenhum convite enviado</strong><p>Os convites enviados aparecem aqui com o status de cada um.</p></div>
      ) : invites ? (
        <ul className="invite-list" aria-busy={loading}>
          {invites.map((invite) => (
            <li key={invite.id}>
              <div>
                <strong>{invite.email}</strong>
                <span>{managedRoleLabels[invite.role]} · enviado em {formatInstant(invite.createdAt)} · {invite.status === 'accepted' ? 'aceito' : `vale até ${formatInstant(invite.expiresAt)}`}</span>
              </div>
              <span className={statusClass[invite.status]}>{inviteStatusLabels[invite.status]}</span>
              {invite.status !== 'accepted' ? (
                <Button type="button" variant="secondary" loading={resending.has(invite.id)} onClick={() => void resend(invite)}>
                  Reenviar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
