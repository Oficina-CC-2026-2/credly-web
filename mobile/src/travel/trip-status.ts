import type { TripStatus } from './trip-service'

/**
 * Rótulos dos status da viagem publicados pelo servidor (TripStatus):
 * `aberta` → (fechar) `aguardando_aprovacao` → `aprovada` | `rejeitada`.
 * `encerrada` é legado: o fechamento atual já envia a viagem para aprovação.
 */
export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  aberta: 'Aberta',
  aguardando_aprovacao: 'Aguardando aprovação',
  aprovada: 'Aprovada',
  rejeitada: 'Rejeitada',
  encerrada: 'Encerrada',
}

export function tripStatusLabel(status: string): string {
  return (TRIP_STATUS_LABELS as Record<string, string>)[status] ?? status
}

/** Texto de somente leitura mostrado quando a viagem não aceita mais alterações. */
export function lockedTripNotice(status: string): string {
  switch (status) {
    case 'aguardando_aprovacao':
      return 'Esta viagem foi enviada e aguarda a decisão do gestor. Você será avisado quando houver resposta.'
    case 'aprovada':
      return 'Esta viagem foi aprovada (somente leitura).'
    case 'rejeitada':
      return 'Esta viagem foi rejeitada. Reabra a viagem para corrigir as despesas e enviá-la de novo.'
    default:
      return 'Esta viagem está encerrada (somente leitura).'
  }
}

/** Confirmação mostrada depois de fechar a viagem. */
export function closeSuccessText(status: string): string {
  return status === 'aguardando_aprovacao'
    ? 'Viagem enviada para aprovação! Resumo consolidado salvo.'
    : 'Viagem encerrada com sucesso! Resumo consolidado salvo.'
}
