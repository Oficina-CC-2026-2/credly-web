import { paymentBadgeClass } from '../format'
import type { PaymentStatus } from '../types'
import { batchStatusLabels } from './batch-labels'

export function BatchStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span className={paymentBadgeClass[status]}>
      <span className="sr-only">Lote: </span>{batchStatusLabels[status]}
    </span>
  )
}
