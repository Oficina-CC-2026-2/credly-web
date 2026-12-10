import type { ReactNode } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { ModalDialog } from '../../../components/ModalDialog'
import { formatCurrency, formatInstant } from '../../approvals/format'
import type { PaymentBatch } from '../types'
import { BatchStatusBadge } from './BatchStatusBadge'
import { PaymentStatusBadge } from './PaymentStatusBadge'
import { pluralTrips } from './totals'

export type BatchNotice = { tone: 'success' | 'error'; text: string }

type BatchDetailDialogProps = {
  // null enquanto o lote carrega ou quando a busca falhou (`error`).
  batch: PaymentBatch | null
  error: string
  notice: BatchNotice | null
  canOperate: boolean
  onMarkPaid: () => void
  onMarkFailed: () => void
  onClose: () => void
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>
}

// Detalhe do lote: viagens, dados do pagamento ou da falha e, para o financeiro, as ações de um lote
// que ainda aguarda o pagamento. O admin só lê.
export function BatchDetailDialog({ batch, error, notice, canOperate, onMarkPaid, onMarkFailed, onClose }: BatchDetailDialogProps) {
  return (
    <ModalDialog title="Lote de pagamento" onClose={onClose} className="payments-dialog">
      {notice ? <FeedbackMessage tone={notice.tone}>{notice.text}</FeedbackMessage> : null}

      {!batch && error ? <FeedbackMessage tone="error">{error}</FeedbackMessage> : null}
      {!batch && !error ? <div className="panel-state" aria-busy="true"><p role="status">Carregando o lote…</p></div> : null}

      {batch ? (
        <>
          <div className="payments-detail__head">
            <BatchStatusBadge status={batch.status} />
            <span>{pluralTrips(batch.trips.length)} · <strong>{formatCurrency(batch.total)}</strong></span>
          </div>

          <dl className="payments-facts">
            <Fact label="Criado em">{formatInstant(batch.createdAt)}</Fact>
            <Fact label="Criado por">{batch.createdByName ?? '—'}</Fact>
            {batch.status === 'paga' ? (
              <>
                <Fact label="Pago por">{batch.paidByName ?? '—'}</Fact>
                <Fact label="Pago em">{batch.paidAt ? formatInstant(batch.paidAt) : '—'}</Fact>
                <Fact label="Referência">{batch.paymentReference ?? '—'}</Fact>
              </>
            ) : null}
            {batch.status === 'falhou' ? (
              <>
                <Fact label="Falha registrada em">{batch.failedAt ? formatInstant(batch.failedAt) : '—'}</Fact>
                <Fact label="Motivo">{batch.failureReason ?? '—'}</Fact>
              </>
            ) : null}
          </dl>

          <div className="rule-table-wrapper">
            <table className="rule-table payments-table">
              <caption className="sr-only">Viagens do lote</caption>
              <thead>
                <tr>
                  <th scope="col">Colaborador</th>
                  <th scope="col">Viagem</th>
                  <th scope="col" className="payments-amount">Valor</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {batch.trips.map((trip) => (
                  <tr key={trip.tripId}>
                    <td>{trip.ownerName}</td>
                    <td>Saída de {trip.originCity}</td>
                    <td className="payments-amount">{formatCurrency(trip.amount)}</td>
                    <td><PaymentStatusBadge status={trip.paymentStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {batch.status === 'em_lote' && !canOperate ? (
            <p className="payments-dialog__hint">Aguardando o financeiro registrar o pagamento ou a falha.</p>
          ) : null}
        </>
      ) : null}

      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onClose}>Fechar</Button>
        {batch && canOperate && batch.status === 'em_lote' ? (
          <>
            <Button type="button" variant="secondary" onClick={onMarkFailed}>Registrar falha</Button>
            <Button type="button" onClick={onMarkPaid}>Marcar como pago</Button>
          </>
        ) : null}
      </div>
    </ModalDialog>
  )
}
