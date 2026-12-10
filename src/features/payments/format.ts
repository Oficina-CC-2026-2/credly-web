import type { PaymentStatus } from './types'

export const paymentBadgeClass: Record<PaymentStatus, string> = {
  pendente: 'status-badge status-badge--pending',
  em_lote: 'status-badge status-badge--pending',
  paga: 'status-badge',
  falhou: 'status-badge status-badge--error',
}

// <input type="datetime-local"> entrega "AAAA-MM-DDTHH:mm" sem fuso. A API exige fuso e recusa o
// futuro; o painel trabalha em Brasília (UTC-3 o ano todo desde 2019, como o servidor assume).
export function brasiliaLocalToIso(value: string): string {
  const text = value.trim()
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(text)
  if (!match) throw new Error('Informe a data e a hora do pagamento.')
  return `${match[1]}T${match[2]}:${match[3] ?? '00'}-03:00`
}

// "AAAA-MM-DDTHH:mm" de agora em Brasília, para o limite `max` do campo de data e hora.
export function nowBrasiliaLocal(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() - 3 * 60 * 60 * 1000)
  return shifted.toISOString().slice(0, 16)
}
