import { useId, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { ModalDialog } from '../../../components/ModalDialog'
import { formatCurrency } from '../../approvals/format'
import { userFacingError } from '../../sprint3/error-message'
import { PAYMENT_FAILURE_REASON_MAX } from '../payment-service'
import type { PaymentBatch } from '../types'
import { pluralTrips } from './totals'

type MarkFailedDialogProps = {
  batch: PaymentBatch
  // Rejeita com o erro da API; resolve quando a falha foi registrada (ou a tela já tratou o 409).
  onConfirm: (reason: string) => Promise<void>
  onClose: () => void
}

export function MarkFailedDialog({ batch, onConfirm, onClose }: MarkFailedDialogProps) {
  const ids = useId()
  const reasonRef = useRef<HTMLTextAreaElement>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const trimmed = reason.trim()
    if (!trimmed) {
      setReasonError('Informe o motivo da falha.')
      reasonRef.current?.focus()
      return
    }
    setReasonError('')
    setBusy(true)
    setError('')
    try {
      await onConfirm(trimmed)
    } catch (failure) {
      setError(userFacingError(failure))
      setBusy(false)
    }
  }

  return (
    <ModalDialog title="Registrar falha no pagamento" role="alertdialog" busy={busy} onClose={onClose} className="payments-dialog payments-dialog--form">
      <p>
        Lote de {pluralTrips(batch.trips.length)}, total de {formatCurrency(batch.total)}. Ao registrar a falha, as viagens
        deste lote voltam a poder entrar em um novo lote e cada colaborador é avisado. O registro não pode ser desfeito.
      </p>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <div className="field-group">
          <label htmlFor={`${ids}-reason`}>Motivo da falha</label>
          <textarea
            id={`${ids}-reason`}
            ref={reasonRef}
            rows={4}
            value={reason}
            maxLength={PAYMENT_FAILURE_REASON_MAX}
            onChange={(event) => { setReason(event.target.value); setReasonError('') }}
            aria-invalid={Boolean(reasonError)}
            aria-describedby={`${reasonError ? `${ids}-reason-error ` : ''}${ids}-reason-count`}
            aria-required="true"
            disabled={busy}
            placeholder="Ex.: o banco recusou a chave PIX de uma das contas"
          />
          <small id={`${ids}-reason-count`}>{reason.length}/{PAYMENT_FAILURE_REASON_MAX} caracteres</small>
          {reasonError ? <p className="field-error" id={`${ids}-reason-error`} role="alert">{reasonError}</p> : null}
        </div>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Confirmar falha</Button>
        </div>
      </form>
    </ModalDialog>
  )
}
