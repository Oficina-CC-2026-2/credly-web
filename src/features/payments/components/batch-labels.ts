import type { PaymentStatus } from '../types'

// A situação de um lote tem nomes próprios: "em_lote" é um lote aguardando o pagamento.
export const batchStatusLabels: Record<PaymentStatus, string> = {
  pendente: 'Pendente',
  em_lote: 'Aguardando pagamento',
  paga: 'Pago',
  falhou: 'Falhou',
}
