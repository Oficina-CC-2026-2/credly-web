import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { ModalDialog } from '../../../components/ModalDialog'
import { formatCurrency } from '../../approvals/format'
import { pluralTrips } from './totals'

type CreateBatchDialogProps = {
  count: number
  total: number
  busy: boolean
  error: string
  onConfirm: () => void
  onClose: () => void
}

// Confirmação da criação do lote. O erro vem de fora (a tela traduz o 409 em viagens com nome) e
// aparece aqui dentro, com a seleção intacta para tentar de novo.
export function CreateBatchDialog({ count, total, busy, error, onConfirm, onClose }: CreateBatchDialogProps) {
  return (
    <ModalDialog title="Criar lote de pagamento?" role="alertdialog" busy={busy} onClose={onClose}>
      <p>
        O lote terá {pluralTrips(count)}, num total de {formatCurrency(total)}. Depois de criado, ele fica aguardando
        o registro do pagamento e as viagens saem da fila de pendentes.
      </p>
      <FeedbackMessage tone="error">{error}</FeedbackMessage>
      <div className="form-actions">
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="button" loading={busy} disabled={count === 0} onClick={onConfirm}>Confirmar criação do lote</Button>
      </div>
    </ModalDialog>
  )
}
