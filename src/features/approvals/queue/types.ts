import { tripFromDto, tripRiskFromDto, type Trip, type TripAntifraudSummaryDto, type TripDto, type TripRisk } from '../types'

// GET /approvals/trips (fila de aprovação) e POST /approvals/trips/approve (lote), S5-14.
// `compliant` quer dizer "apta ao lote": além da política, a API deixa de fora a viagem com despesa
// corrigida pelo colaborador, com alerta antifraude ou aguardando decisão explícita do gestor.
export const BATCH_APPROVAL_LIMIT = 50

export type PendingTripDto = TripDto & {
  expense_count: number
  total: string
  compliant: boolean
  noncompliance_reason: string | null
  submitted_at?: string | null
  // Resumo antifraude da viagem; ausente em servidor antigo.
  antifraud?: TripAntifraudSummaryDto | null
}

export type PendingTripListDto = { items: PendingTripDto[]; page: number; page_size: number; total: number }

export type BatchSkipCode = 'nao_encontrada' | 'propria_viagem' | 'fora_da_fila' | 'nao_conforme'

export type BatchApprovalDto = {
  batch_id: string
  approved: TripDto[]
  skipped: { trip_id: string; code: BatchSkipCode; reason: string }[]
}

export type QueueTrip = {
  id: string
  userId: string
  originCity: string
  startDate: string
  endDate: string | null
  expenseCount: number
  total: string
  compliant: boolean
  noncomplianceReason: string | null
  submittedAt: string | null
  // Sinais de risco da viagem; null quando a API não os envia.
  risk: TripRisk | null
}

export type QueuePage = { items: QueueTrip[]; page: number; pageSize: number; total: number }

export type SkippedTrip = { tripId: string; code: BatchSkipCode; reason: string }
export type BatchApprovalResult = { batchId: string; approved: Trip[]; skipped: SkippedTrip[] }

export type QueueQuery = { compliantOnly?: boolean; page?: number; pageSize?: number }

export function queueTripFromDto(dto: PendingTripDto): QueueTrip {
  return {
    id: dto.id,
    userId: dto.user_id,
    originCity: dto.origin_city,
    startDate: dto.start_date,
    endDate: dto.end_date,
    expenseCount: dto.expense_count,
    total: dto.total,
    compliant: dto.compliant,
    noncomplianceReason: dto.noncompliance_reason ?? null,
    submittedAt: dto.submitted_at ?? null,
    risk: tripRiskFromDto(dto.antifraud),
  }
}

export function queuePageFromDto(dto: PendingTripListDto): QueuePage {
  return { items: dto.items.map(queueTripFromDto), page: dto.page, pageSize: dto.page_size, total: dto.total }
}

export function batchResultFromDto(dto: BatchApprovalDto): BatchApprovalResult {
  return {
    batchId: dto.batch_id,
    approved: dto.approved.map(tripFromDto),
    skipped: dto.skipped.map((item) => ({ tripId: item.trip_id, code: item.code, reason: item.reason })),
  }
}

export const skipCodeLabels: Record<BatchSkipCode, string> = {
  nao_encontrada: 'Viagem não encontrada',
  propria_viagem: 'Você não pode aprovar a própria viagem',
  fora_da_fila: 'A viagem já foi decidida ou saiu da fila',
  nao_conforme: 'Não apta à aprovação em lote',
}
