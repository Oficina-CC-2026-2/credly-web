import type { BackendRole } from '../auth/types/auth'
import type { Trip } from './types'

export type BoardColumnId = 'aguardando' | 'em_analise' | 'aprovado' | 'rejeitado'
export type ApprovalBoard = Record<BoardColumnId, Trip[]>

export const boardColumns: ReadonlyArray<{ id: BoardColumnId; title: string }> = [
  { id: 'aguardando', title: 'Aguardando' },
  { id: 'em_analise', title: 'Em análise' },
  { id: 'aprovado', title: 'Aprovado' },
  { id: 'rejeitado', title: 'Rejeitado' },
]

// Limite de RejectionRequest.reason no credly-server (S5-08).
export const REJECTION_REASON_MAX = 500

// O backend não tem status "em análise": é uma viagem aguardando_aprovacao que o
// gestor abriu para revisar (marcação guardada no navegador, ver analysis-store.ts).
function columnOf(trip: Trip, inAnalysis: ReadonlySet<string>): BoardColumnId | null {
  switch (trip.status) {
    case 'aguardando_aprovacao':
      return inAnalysis.has(trip.id) ? 'em_analise' : 'aguardando'
    case 'aprovada':
      return 'aprovado'
    case 'rejeitada':
      return 'rejeitado'
    default:
      return null // aberta ou encerrada: ainda não foi enviada para aprovação
  }
}

export function buildBoard(
  trips: readonly Trip[],
  { tenantId, inAnalysis }: { tenantId: string | null; inAnalysis: ReadonlySet<string> },
): ApprovalBoard {
  const board: ApprovalBoard = { aguardando: [], em_analise: [], aprovado: [], rejeitado: [] }
  if (!tenantId) return board
  for (const trip of trips) {
    if (trip.tenantId !== tenantId) continue
    const column = columnOf(trip, inAnalysis)
    if (column) board[column].push(trip)
  }
  return board
}

export type DecisionAvailability = { allowed: true } | { allowed: false; reason: string }

// Espelha as regras da S5-08 para a tela não oferecer ação que a API recusa.
export function decisionAvailability(
  trip: Trip,
  user: { id: string; role: BackendRole },
): DecisionAvailability {
  if (user.role !== 'admin') {
    return { allowed: false, reason: 'Somente gestores (Admin) aprovam ou rejeitam viagens.' }
  }
  if (trip.status !== 'aguardando_aprovacao') {
    return { allowed: false, reason: 'Esta viagem já foi decidida.' }
  }
  if (trip.userId === user.id) {
    return { allowed: false, reason: 'Você não pode decidir a própria viagem.' }
  }
  return { allowed: true }
}

export type RejectionReasonResult = { ok: true; reason: string } | { ok: false; message: string }

export function validateRejectionReason(text: string): RejectionReasonResult {
  const reason = text.trim()
  if (!reason) return { ok: false, message: 'Informe o motivo da rejeição.' }
  if (reason.length > REJECTION_REASON_MAX) {
    return { ok: false, message: `O motivo pode ter no máximo ${REJECTION_REASON_MAX} caracteres.` }
  }
  return { ok: true, reason }
}
