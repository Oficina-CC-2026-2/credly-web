import { useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { REJECTION_REASON_MAX, validateRejectionReason, type DecisionAvailability } from '../approval-board'
import type { TripStatus } from '../types'

type TripDecisionActionsProps = {
  status: TripStatus
  availability: DecisionAvailability
  sending: boolean
  onApprove: () => void
  onReject: (reason: string) => void
  onBackToWaiting: () => void
}

export function TripDecisionActions({
  status,
  availability,
  sending,
  onApprove,
  onReject,
  onBackToWaiting,
}: TripDecisionActionsProps) {
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')

  if (status === 'aprovada') return <p className="approval-dialog__note">Viagem aprovada.</p>
  if (status === 'rejeitada') return <p className="approval-dialog__note">Viagem rejeitada.</p>
  if (!availability.allowed) return <p className="approval-dialog__note">{availability.reason}</p>

  function submitRejection(event: FormEvent) {
    event.preventDefault()
    const result = validateRejectionReason(reason)
    if (!result.ok) {
      setReasonError(result.message)
      return
    }
    onReject(result.reason)
  }

  if (rejecting && !sending) {
    return (
      <form className="approval-reject-form" onSubmit={submitRejection} noValidate>
        <div className="field-group">
          <label htmlFor="approval-reject-reason">Motivo da rejeição</label>
          <textarea
            id="approval-reject-reason"
            value={reason}
            maxLength={REJECTION_REASON_MAX}
            aria-invalid={Boolean(reasonError)}
            aria-describedby="approval-reject-counter"
            onChange={(event) => { setReason(event.target.value); setReasonError('') }}
            onKeyDown={(event) => { if (event.key === 'Escape' && reason) event.stopPropagation() }}
            autoFocus
          />
          <span id="approval-reject-counter" className="approval-reject-form__counter">
            {reason.length} de {REJECTION_REASON_MAX} caracteres
          </span>
          {reasonError ? <p className="field-error" role="alert">{reasonError}</p> : null}
        </div>
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={() => { setRejecting(false); setReasonError('') }}>Cancelar</Button>
          <Button type="submit">Confirmar rejeição</Button>
        </div>
      </form>
    )
  }

  return (
    <>
      {sending ? <p className="approval-dialog__note" role="status">Enviando a decisão…</p> : null}
      <div className="form-actions form-actions--spread">
        <Button type="button" variant="secondary" disabled={sending} onClick={onBackToWaiting}>Voltar para aguardando</Button>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={sending} onClick={() => setRejecting(true)}>Rejeitar viagem</Button>
          <Button type="button" disabled={sending} onClick={onApprove}>Aprovar viagem</Button>
        </div>
      </div>
    </>
  )
}
