import type { TripStatus } from './types'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

// Só para campos de data ("AAAA-MM-DD"): lê o texto, porque new Date() trataria como UTC e
// mostraria o dia anterior no fuso de Brasília. Para instantes (decided_at, created_at,
// expires_at...) use formatInstant: cortar o texto de um instante mostra o dia em UTC, que
// à noite em Brasília já é o dia seguinte.
export function formatDate(isoDate: string) {
  const [year, month, day] = isoDate.slice(0, 10).split('-')
  return `${day}/${month}/${year}`
}

// Instante ISO (UTC) no fuso de Brasília, o mesmo em que o servidor fecha dias e meses.
export function formatInstant(isoInstant: string) {
  return new Date(isoInstant).toLocaleString('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  })
}

export function formatPeriod(start: string, end: string | null) {
  return end ? `${formatDate(start)} a ${formatDate(end)}` : `desde ${formatDate(start)}`
}

// A API devolve Decimal como texto ("120.00").
export function formatCurrency(value: string | number | null | undefined) {
  if (value === null || value === undefined) return '—'
  const text = typeof value === 'string' ? value.trim() : String(value)
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) return '—'
  const amount = Number(text)
  return Number.isFinite(amount) ? currency.format(amount) : '—'
}

// "AAAA-MM" vira "MM/AAAA".
export function formatMonth(value: string) {
  return value.split('-').reverse().join('/')
}

export function formatDuration(seconds: number) {
  const hours = seconds / 3600
  if (hours < 1) return `${Math.max(1, Math.round(seconds / 60))} min`
  const format = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  return hours < 48 ? `${format(hours)} h` : `${format(hours / 24)} dias`
}

export const tripStatusLabels: Record<TripStatus, string> = {
  aberta: 'Aberta',
  encerrada: 'Encerrada',
  aguardando_aprovacao: 'Aguardando',
  aprovada: 'Aprovada',
  rejeitada: 'Rejeitada',
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Não foi possível concluir. Tente novamente.'
