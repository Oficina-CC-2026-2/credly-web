import { useId, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { ModalDialog } from '../../../components/ModalDialog'
import { formatCurrency } from '../../approvals/format'
import { userFacingError } from '../../sprint3/error-message'
import { brasiliaLocalToIso, nowBrasiliaLocal } from '../format'
import { PAYMENT_REFERENCE_MAX, type MarkPaidInput } from '../payment-service'
import type { PaymentBatch } from '../types'
import { pluralTrips } from './totals'

type MarkPaidDialogProps = {
  batch: PaymentBatch
  // Rejeita com o erro da API; resolve quando o lote foi pago (ou a tela já tratou o 409).
  onConfirm: (input: MarkPaidInput) => Promise<void>
  onClose: () => void
}

type FieldErrors = { reference?: string; paidAt?: string }

export function MarkPaidDialog({ batch, onConfirm, onClose }: MarkPaidDialogProps) {
  const ids = useId()
  const referenceRef = useRef<HTMLInputElement>(null)
  const paidAtRef = useRef<HTMLInputElement>(null)
  // Limite do campo fixado ao abrir; a conferência final compara com o "agora" do envio.
  const [maxPaidAt] = useState(() => nowBrasiliaLocal())
  const [reference, setReference] = useState('')
  const [paidAt, setPaidAt] = useState(maxPaidAt)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const trimmed = reference.trim()
    const next: FieldErrors = {}
    if (!trimmed) next.reference = 'Informe a referência do pagamento.'
    if (!paidAt) next.paidAt = 'Informe a data e a hora do pagamento.'
    else if (paidAt > nowBrasiliaLocal()) next.paidAt = 'A data e a hora do pagamento não podem estar no futuro.'
    setErrors(next)
    if (next.reference || next.paidAt) {
      const firstInvalid = next.reference ? referenceRef : paidAtRef
      firstInvalid.current?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      await onConfirm({ reference: trimmed, paidAt: brasiliaLocalToIso(paidAt) })
    } catch (reason) {
      setError(userFacingError(reason))
      setBusy(false)
    }
  }

  return (
    <ModalDialog title="Marcar lote como pago" role="alertdialog" busy={busy} onClose={onClose} className="payments-dialog payments-dialog--form">
      <p>
        {pluralTrips(batch.trips.length)} · total de <strong>{formatCurrency(batch.total)}</strong>. Depois de registrado, o
        pagamento não pode ser alterado e cada colaborador é avisado.
      </p>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <div className="field-group">
          <label htmlFor={`${ids}-reference`}>Referência do pagamento</label>
          <input
            id={`${ids}-reference`}
            ref={referenceRef}
            value={reference}
            maxLength={PAYMENT_REFERENCE_MAX}
            onChange={(event) => { setReference(event.target.value); setErrors((current) => ({ ...current, reference: undefined })) }}
            aria-invalid={Boolean(errors.reference)}
            aria-describedby={`${errors.reference ? `${ids}-reference-error ` : ''}${ids}-reference-count`}
            aria-required="true"
            disabled={busy}
            placeholder="Ex.: PIX-20261209-00042"
          />
          <small id={`${ids}-reference-count`}>{reference.length}/{PAYMENT_REFERENCE_MAX} caracteres. Código do PIX, do boleto ou do arquivo de remessa.</small>
          {errors.reference ? <p className="field-error" id={`${ids}-reference-error`} role="alert">{errors.reference}</p> : null}
        </div>
        <div className="field-group">
          <label htmlFor={`${ids}-paid-at`}>Data e hora do pagamento (Brasília)</label>
          <input
            id={`${ids}-paid-at`}
            ref={paidAtRef}
            type="datetime-local"
            value={paidAt}
            max={maxPaidAt}
            onChange={(event) => { setPaidAt(event.target.value); setErrors((current) => ({ ...current, paidAt: undefined })) }}
            aria-invalid={Boolean(errors.paidAt)}
            aria-describedby={errors.paidAt ? `${ids}-paid-at-error` : undefined}
            aria-required="true"
            disabled={busy}
          />
          {errors.paidAt ? <p className="field-error" id={`${ids}-paid-at-error`} role="alert">{errors.paidAt}</p> : null}
        </div>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Confirmar pagamento</Button>
        </div>
      </form>
    </ModalDialog>
  )
}
