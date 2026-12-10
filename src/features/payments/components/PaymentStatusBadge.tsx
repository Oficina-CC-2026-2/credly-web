import { paymentBadgeClass } from '../format'
import { paymentStatusLabels, type PaymentStatus } from '../types'

// Selo da situação de pagamento. O rótulo vem com o prefixo "Pagamento" para leitores de tela e
// para não se confundir com o status de aprovação da viagem ("Aprovada").
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span className={paymentBadgeClass[status]}>
      <span className="sr-only">Pagamento: </span>{paymentStatusLabels[status]}
    </span>
  )
}
