import type { BackendRole } from '../auth/types/auth'
import type { Trip, TripRisk, TripStatus } from './types'

export type BoardColumnId = 'aguardando' | 'em_analise' | 'aprovado' | 'rejeitado'
export type ApprovalBoard = Record<BoardColumnId, Trip[]>

// Status que o quadro mostra: cada um vira uma consulta GET /trips?status=... (aberta
// e encerrada nunca entram, então nem são pedidas). "Aguardando" e "Em análise" saem
// do mesmo status da API.
export const boardStatuses: readonly TripStatus[] = ['aguardando_aprovacao', 'aprovada', 'rejeitada']

// Tamanho da janela de cada consulta (máximo de `limit` em GET /trips). O quadro
// traz as viagens mais recentes de cada status; o filtro de período refina.
export const BOARD_STATUS_LIMIT = 200

// Período (datas de início da viagem, AAAA-MM-DD, inclusivas) aplicado ao quadro.
export type BoardPeriod = { from?: string; to?: string }

// Algum status voltou com a janela cheia: pode haver viagens mais antigas fora do quadro.
export function hasTruncatedColumns(trips: readonly Trip[]): boolean {
  return boardStatuses.some((status) => trips.filter((trip) => trip.status === status).length >= BOARD_STATUS_LIMIT)
}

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

// Tela de revisão da viagem (ApprovalDetail). Com `pending`, leva à primeira despesa que ainda
// espera decisão (âncora tratada pela própria tela de revisão).
export const PENDING_EXPENSES_ANCHOR = 'despesas-pendentes'

export function tripReviewPath(tripId: string, { pending = false }: { pending?: boolean } = {}): string {
  const path = `/app/admin/aprovacoes/${encodeURIComponent(tripId)}`
  return pending ? `${path}#${PENDING_EXPENSES_ANCHOR}` : path
}

// Mostrado quando POST /trips/{id}/approve responde 409 por despesa com correção ou alerta sem decisão.
export const PENDING_EXPENSES_MESSAGE = 'Esta viagem tem despesas com correção do colaborador ou alerta de risco sem decisão.'

// Por que "Aprovar viagem" está indisponível: a API recusa a aprovação enquanto houver despesa com
// correção do colaborador ou alerta de risco sem decisão do gestor. Rejeitar continua livre.
export type ApproveBlock = { message: string; reviewPath: string }

export function approveBlockFor(tripId: string, risk: TripRisk | null | undefined): ApproveBlock | null {
  if (!risk?.requiresReview) return null
  const count = risk.expensesToReview
  const pending = count > 0
    ? `Falta decidir ${count} ${count === 1 ? 'despesa' : 'despesas'} com correção do colaborador ou alerta de risco.`
    : 'Há despesas com correção do colaborador ou alerta de risco sem decisão.'
  return {
    message: `${pending} Aprove ou rejeite cada uma na revisão completa antes de aprovar a viagem.`,
    reviewPath: tripReviewPath(tripId, { pending: true }),
  }
}
