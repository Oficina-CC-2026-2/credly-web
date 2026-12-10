import { describe, expect, it } from 'vitest'
import {
  BOARD_STATUS_LIMIT,
  PENDING_EXPENSES_ANCHOR,
  REJECTION_REASON_MAX,
  approveBlockFor,
  boardColumns,
  boardStatuses,
  buildBoard,
  decisionAvailability,
  hasTruncatedColumns,
  tripReviewPath,
  validateRejectionReason,
} from './approval-board'
import type { Trip, TripStatus } from './types'

const TENANT_A = 'tenant-a'
const TENANT_B = 'tenant-b'
const admin = { id: 'admin-1', role: 'admin' as const }

function trip(id: string, status: TripStatus, overrides: Partial<Trip> = {}): Trip {
  return {
    id,
    tenantId: TENANT_A,
    userId: 'colaborador-1',
    originCity: 'Brasília',
    startDate: '2026-10-20',
    endDate: '2026-10-24',
    status,
    ...overrides,
  }
}

const ids = (trips: readonly Trip[]) => trips.map((item) => item.id)

describe('S5-09 · regras do quadro de aprovação', () => {
  it('tem as colunas aguardando, em análise, aprovado e rejeitado, nessa ordem', () => {
    expect(boardColumns.map((column) => [column.id, column.title])).toEqual([
      ['aguardando', 'Aguardando'],
      ['em_analise', 'Em análise'],
      ['aprovado', 'Aprovado'],
      ['rejeitado', 'Rejeitado'],
    ])
  })

  it('distribui cada viagem na coluna do seu status', () => {
    const board = buildBoard(
      [trip('t1', 'aguardando_aprovacao'), trip('t2', 'aprovada'), trip('t3', 'rejeitada')],
      { tenantId: TENANT_A, inAnalysis: new Set() },
    )

    expect(ids(board.aguardando)).toEqual(['t1'])
    expect(ids(board.em_analise)).toEqual([])
    expect(ids(board.aprovado)).toEqual(['t2'])
    expect(ids(board.rejeitado)).toEqual(['t3'])
  })

  it('viagem aguardando marcada como em análise vai para a coluna em análise', () => {
    const board = buildBoard(
      [trip('t1', 'aguardando_aprovacao'), trip('t2', 'aguardando_aprovacao')],
      { tenantId: TENANT_A, inAnalysis: new Set(['t2']) },
    )

    expect(ids(board.aguardando)).toEqual(['t1'])
    expect(ids(board.em_analise)).toEqual(['t2'])
  })

  it('a marcação em análise não tira do lugar uma viagem já decidida', () => {
    const board = buildBoard(
      [trip('t1', 'aprovada'), trip('t2', 'rejeitada')],
      { tenantId: TENANT_A, inAnalysis: new Set(['t1', 't2']) },
    )

    expect(ids(board.em_analise)).toEqual([])
    expect(ids(board.aprovado)).toEqual(['t1'])
    expect(ids(board.rejeitado)).toEqual(['t2'])
  })

  it('viagens que ainda não foram enviadas ficam fora do quadro', () => {
    const board = buildBoard(
      [trip('t1', 'aberta'), trip('t2', 'encerrada')],
      { tenantId: TENANT_A, inAnalysis: new Set() },
    )

    for (const column of boardColumns) expect(board[column.id]).toEqual([])
  })

  it('só entram viagens do tenant do token', () => {
    const board = buildBoard(
      [
        trip('t1', 'aguardando_aprovacao'),
        trip('t2', 'aguardando_aprovacao', { tenantId: TENANT_B }),
        trip('t3', 'aprovada', { tenantId: TENANT_B }),
      ],
      { tenantId: TENANT_A, inAnalysis: new Set() },
    )

    expect(ids(board.aguardando)).toEqual(['t1'])
    expect(ids(board.aprovado)).toEqual([])
  })

  it('sem tenant no token o quadro fica vazio', () => {
    const board = buildBoard([trip('t1', 'aguardando_aprovacao')], { tenantId: null, inAnalysis: new Set() })

    expect(ids(board.aguardando)).toEqual([])
  })

  it('mantém a ordem em que a API devolveu as viagens', () => {
    const board = buildBoard(
      [trip('t3', 'aguardando_aprovacao'), trip('t1', 'aguardando_aprovacao'), trip('t2', 'aguardando_aprovacao')],
      { tenantId: TENANT_A, inAnalysis: new Set() },
    )

    expect(ids(board.aguardando)).toEqual(['t3', 't1', 't2'])
  })

  it('só os status exibidos no quadro são consultados, e a janela é a máxima de GET /trips', () => {
    expect(boardStatuses).toEqual(['aguardando_aprovacao', 'aprovada', 'rejeitada'])
    expect(BOARD_STATUS_LIMIT).toBe(200)
  })

  it('avisa que há viagens fora do quadro quando um status volta com a janela cheia', () => {
    const full = Array.from({ length: BOARD_STATUS_LIMIT }, (_, index) => trip(`a${index}`, 'aprovada'))
    expect(hasTruncatedColumns(full)).toBe(true)
    expect(hasTruncatedColumns(full.slice(1))).toBe(false)
  })

  it('a janela cheia de um status não é somada às dos outros', () => {
    const mixed = [
      ...Array.from({ length: 150 }, (_, index) => trip(`a${index}`, 'aprovada')),
      ...Array.from({ length: 150 }, (_, index) => trip(`r${index}`, 'rejeitada')),
    ]
    expect(hasTruncatedColumns(mixed)).toBe(false)
  })

  it('admin pode decidir viagem aguardando de outra pessoa', () => {
    expect(decisionAvailability(trip('t1', 'aguardando_aprovacao'), admin)).toEqual({ allowed: true })
  })

  it('admin não pode decidir a própria viagem', () => {
    expect(decisionAvailability(trip('t1', 'aguardando_aprovacao', { userId: admin.id }), admin)).toEqual({
      allowed: false,
      reason: 'Você não pode decidir a própria viagem.',
    })
  })

  it('somente o papel admin decide', () => {
    for (const role of ['colaborador', 'financeiro', 'super_admin'] as const) {
      expect(decisionAvailability(trip('t1', 'aguardando_aprovacao'), { id: 'outra', role })).toEqual({
        allowed: false,
        reason: 'Somente gestores (Admin) aprovam ou rejeitam viagens.',
      })
    }
  })

  it('viagem já decidida não pode ser decidida de novo', () => {
    expect(decisionAvailability(trip('t1', 'aprovada'), admin)).toEqual({
      allowed: false,
      reason: 'Esta viagem já foi decidida.',
    })
  })

  it('motivo da rejeição é obrigatório', () => {
    expect(validateRejectionReason('   ')).toEqual({ ok: false, message: 'Informe o motivo da rejeição.' })
  })

  it('motivo da rejeição chega sem espaços nas pontas', () => {
    expect(validateRejectionReason('  Nota fiscal ilegível  ')).toEqual({ ok: true, reason: 'Nota fiscal ilegível' })
  })

  it('motivo da rejeição aceita até 500 caracteres', () => {
    expect(REJECTION_REASON_MAX).toBe(500)
    expect(validateRejectionReason('a'.repeat(500)).ok).toBe(true)
    expect(validateRejectionReason('a'.repeat(501))).toEqual({
      ok: false,
      message: 'O motivo pode ter no máximo 500 caracteres.',
    })
  })
})

describe('despesas pendentes de decisão', () => {
  it('leva à revisão da viagem, com a âncora das pendentes quando pedida', () => {
    expect(PENDING_EXPENSES_ANCHOR).toBe('despesas-pendentes')
    expect(tripReviewPath('t1')).toBe('/app/admin/aprovacoes/t1')
    expect(tripReviewPath('t1', { pending: true })).toBe('/app/admin/aprovacoes/t1#despesas-pendentes')
    expect(tripReviewPath('a/b', { pending: true })).toBe('/app/admin/aprovacoes/a%2Fb#despesas-pendentes')
  })

  it('só bloqueia "Aprovar viagem" quando há despesa com correção ou alerta sem decisão', () => {
    expect(approveBlockFor('t1', null)).toBeNull()
    expect(approveBlockFor('t1', undefined)).toBeNull()
    expect(approveBlockFor('t1', { requiresReview: false, expensesToReview: 0, correctedExpenses: 1, alertCount: 2 })).toBeNull()
  })

  it('explica o bloqueio com a contagem e leva às pendentes', () => {
    const one = approveBlockFor('t1', { requiresReview: true, expensesToReview: 1, correctedExpenses: 1, alertCount: 0 })
    expect(one).toEqual({
      message: 'Falta decidir 1 despesa com correção do colaborador ou alerta de risco. Aprove ou rejeite cada uma na revisão completa antes de aprovar a viagem.',
      reviewPath: '/app/admin/aprovacoes/t1#despesas-pendentes',
    })
    const many = approveBlockFor('t1', { requiresReview: true, expensesToReview: 3, correctedExpenses: 0, alertCount: 3 })
    expect(many?.message).toMatch(/^Falta decidir 3 despesas /)
  })

  it('sem contagem da API o texto continua claro', () => {
    const block = approveBlockFor('t1', { requiresReview: true, expensesToReview: 0, correctedExpenses: 0, alertCount: 0 })
    expect(block?.message).toMatch(/^Há despesas com correção do colaborador ou alerta de risco sem decisão\./)
  })
})
