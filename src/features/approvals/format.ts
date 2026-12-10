import type { TripStatus } from './types'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

// Datas e horas ficam em src/lib/datetime.ts (fuso America/Sao_Paulo); reexportadas aqui para
// quem já importa daqui.
export { formatDate, formatInstant, formatMonth, formatPeriod } from '../../lib/datetime'

// A API devolve Decimal como texto ("120.00").
export function formatCurrency(value: string | number | null | undefined) {
  if (value === null || value === undefined) return '—'
  const text = typeof value === 'string' ? value.trim() : String(value)
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) return '—'
  const amount = Number(text)
  return Number.isFinite(amount) ? currency.format(amount) : '—'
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

// Status da despesa (expense.status). `revisao_aprovador`: o colaborador corrigiu a despesa e o
// gestor precisa decidir por ela; `revisar`: leitura da nota com baixa confiança, à espera da
// conferência do colaborador. Qualquer outro valor cai em "registrada", nunca em "desconhecido".
export type ExpenseStatusInfo = { label: string; text: string; className: string }

const expenseStatusInfo: Record<string, ExpenseStatusInfo> = {
  registrada: { label: 'Registrada', text: 'Despesa registrada', className: 'status-badge status-badge--pending' },
  validado: { label: 'Leitura validada', text: 'Despesa registrada', className: 'status-badge' },
  revisar: { label: 'Conferência do colaborador', text: 'Revisão necessária', className: 'status-badge status-badge--pending' },
  revisao_aprovador: { label: 'Correção para decidir', text: 'Correção do colaborador aguardando sua decisão', className: 'status-badge status-badge--alerta' },
  aprovada: { label: 'Aprovada', text: 'Despesa aprovada', className: 'status-badge' },
  rejeitada: { label: 'Rejeitada', text: 'Despesa rejeitada', className: 'status-badge status-badge--error' },
}

export function expenseStatus(status: string | null | undefined): ExpenseStatusInfo {
  return expenseStatusInfo[status ?? ''] ?? expenseStatusInfo.registrada
}

// A despesa ainda não foi decidida pelo gestor: pode ser aprovada ou rejeitada.
export const isExpenseDecided = (status: string | null | undefined) => status === 'aprovada' || status === 'rejeitada'
