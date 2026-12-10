import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { REJECTION_REASON_MAX, validateRejectionReason, type ApproveBlock, type DecisionAvailability } from '../approval-board'
import { formatInstant } from '../format'
import { PaymentStatusBadge } from '../../payments/components/PaymentStatusBadge'
import type { TripPayment } from '../../payments/types'
import type { TripStatus } from '../types'
import '../board-risk.css'

type TripDecisionActionsProps = {
  status: TripStatus
  availability: DecisionAvailability
  sending: boolean
  // Despesa com correção ou alerta sem decisão: "Aprovar viagem" fica desabilitado, com a explicação
  // e o atalho para as despesas pendentes. `announce` anuncia o aviso e leva o foco a ele (resposta 409).
  approveBlock?: (ApproveBlock & { announce?: boolean }) | null
  // Situação de pagamento da viagem aprovada, se o índice de pagamentos a trouxe.
  payment?: TripPayment | null
  onApprove: () => void
  onReject: (reason: string) => void
  onBackToWaiting: () => void
}

export function TripDecisionActions({
  status,
  availability,
  sending,
  approveBlock = null,
  payment = null,
  onApprove,
  onReject,
  onBackToWaiting,
}: TripDecisionActionsProps) {
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const blockRef = useRef<HTMLParagraphElement>(null)
  const announce = Boolean(approveBlock?.announce)

  // Depois da resposta 409 o botão "Aprovar viagem" passa a desabilitado e perderia o foco.
  useEffect(() => { if (announce) blockRef.current?.focus() }, [announce])

  if (status === 'aprovada') {
    return (
      <>
        <p className="approval-dialog__note">Viagem aprovada.</p>
        {payment ? <PaymentInfo payment={payment} /> : null}
      </>
    )
  }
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
      {approveBlock ? (
        <p
          ref={blockRef}
          id="approval-approve-blocked"
          className="approval-dialog__note board-blocked"
          role={approveBlock.announce ? 'alert' : undefined}
          tabIndex={-1}
        >
          {approveBlock.message}{' '}
          <Link to={approveBlock.reviewPath}>Ir para as despesas pendentes</Link>
        </p>
      ) : null}
      <div className="form-actions form-actions--spread">
        <Button type="button" variant="secondary" disabled={sending} onClick={onBackToWaiting}>Voltar para aguardando</Button>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={sending} onClick={() => setRejecting(true)}>Rejeitar viagem</Button>
          <Button
            type="button"
            disabled={sending || Boolean(approveBlock)}
            aria-describedby={approveBlock ? 'approval-approve-blocked' : undefined}
            onClick={onApprove}
          >
            Aprovar viagem
          </Button>
        </div>
      </div>
    </>
  )
}

// Situação de pagamento depois da aprovação (GET /payments/trips): referência e data quando paga,
// motivo quando falhou.
function PaymentInfo({ payment }: { payment: TripPayment }) {
  return (
    <section className="board-payment" aria-label="Situação do pagamento">
      <span className="board-payment__title" aria-hidden="true">Pagamento</span>
      <PaymentStatusBadge status={payment.paymentStatus} />
      {payment.paymentStatus === 'paga' ? (
        <>
          {payment.paymentReference ? <span>Referência {payment.paymentReference}</span> : null}
          {payment.paidAt ? <span>Paga em {formatInstant(payment.paidAt)}</span> : null}
        </>
      ) : null}
      {payment.paymentStatus === 'falhou' ? (
        <span>Motivo da falha: {payment.failureReason?.trim() || 'não informado'}</span>
      ) : null}
    </section>
  )
}
