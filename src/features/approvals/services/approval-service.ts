import { ApiClient } from '../../auth/services/api-client'
import { ApiError } from '../../auth/services/auth-errors'
import { demoFallback, isDemoSession } from '../../auth/services/demo-mode'
import { validateRejectionReason } from '../approval-board'
import {
  teamMemberFromDto,
  tripDetailFromDto,
  tripFromDto,
  type ExpenseDecisionResultDto,
  type ManagerDashboardData,
  type OcrResultDto,
  type TeamMember,
  type TeamMemberDto,
  type Trip,
  type TripDetail,
  type TripDetailDto,
  type TripDto,
  type TripListDto,
  type TripReviewDto,
} from '../types'

// Único ponto de acesso à API de aprovação: quadro Kanban, tela de revisão da
// viagem (fotos das notas, leitura do OCR, decisão por despesa) e indicadores.
export interface ApprovalService {
  listTrips(): Promise<Trip[]>
  getTripDetail(tripId: string): Promise<TripDetail>
  listTeamMembers(): Promise<TeamMember[]>
  approveTrip(tripId: string): Promise<Trip>
  rejectTrip(tripId: string, reason: string): Promise<Trip>
  getTripReview(tripId: string): Promise<TripReviewDto>
  getExpenseOcr(expenseId: string): Promise<OcrResultDto>
  readReceiptUrl(objectKey: string): Promise<string>
  decideExpense(expenseId: string, decision: 'approve' | 'reject', reason?: string): Promise<ExpenseDecisionResultDto>
  getManagerDashboard(from?: string, to?: string): Promise<ManagerDashboardData>
}

// O que o quadro Kanban consome; as telas recebem só a parte de que precisam.
export type ApprovalBoardService = Pick<
  ApprovalService,
  'listTrips' | 'getTripDetail' | 'listTeamMembers' | 'approveTrip' | 'rejectTrip'
>

type ApprovalApi = Pick<ApiClient, 'request'>

const PAGE_SIZE = 100
const tripPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}`

const DEMO_USERS: TeamMember[] = [
  { id: '00000000-0000-0000-0000-000000000101', name: 'Admin A' },
  { id: '00000000-0000-0000-0000-000000000102', name: 'Financeiro A' },
  { id: '00000000-0000-0000-0000-000000000103', name: 'Colaborador A' },
]

const demoTrips: Trip[] = [
  {
    id: 'trip-joinville-01',
    tenantId: 'bc715849-43e7-4ffd-9a02-f1d886be6567',
    userId: '00000000-0000-0000-0000-000000000103',
    originCity: 'Joinville',
    startDate: '2026-10-22',
    endDate: '2026-10-24',
    status: 'aguardando_aprovacao',
  },
  {
    id: 'trip-ribeirao-02',
    tenantId: 'bc715849-43e7-4ffd-9a02-f1d886be6567',
    userId: '00000000-0000-0000-0000-000000000103',
    originCity: 'Ribeirão Preto',
    startDate: '2026-10-26',
    endDate: '2026-10-28',
    status: 'aguardando_aprovacao',
  },
  {
    id: 'trip-curitiba-03',
    tenantId: 'bc715849-43e7-4ffd-9a02-f1d886be6567',
    userId: '00000000-0000-0000-0000-000000000103',
    originCity: 'Curitiba',
    startDate: '2026-05-15',
    endDate: '2026-05-18',
    status: 'aprovada',
  },
]

export class HttpApprovalService implements ApprovalService {
  constructor(private readonly api: ApprovalApi = new ApiClient()) {}

  async listTrips() {
    if (isDemoSession()) {
      return [...demoTrips]
    }
    try {
      const trips = new Map<string, Trip>()
      for (let page = 1; ; page += 1) {
        const response = await this.api.request<TripListDto>(`/trips?page=${page}&page_size=${PAGE_SIZE}`, { authenticated: true })
        const before = trips.size
        for (const dto of response.items) trips.set(dto.id, tripFromDto(dto))
        if (trips.size >= response.total || trips.size === before) {
          return [...trips.values()]
        }
      }
    } catch (error) {
      return demoFallback(error, () => {
        return [...demoTrips]
      })
    }
  }

  async getTripDetail(tripId: string): Promise<TripDetail> {
    if (isDemoSession()) {
      const trip = demoTrips.find((t) => t.id === tripId) ?? demoTrips[0]
      return {
        trip,
        total: '1385.00',
        expenses: [
          {
            id: 'exp-1',
            date: '2026-10-22',
            categoryName: 'Hospedagem',
            amount: '890.00',
            policyStatus: 'conforme',
            policyReasons: [],
          },
          {
            id: 'exp-2',
            date: '2026-10-23',
            categoryName: 'Alimentação',
            amount: '310.00',
            policyStatus: 'conforme',
            policyReasons: [],
          },
          {
            id: 'exp-3',
            date: '2026-10-24',
            categoryName: 'Transporte',
            amount: '185.00',
            policyStatus: 'conforme',
            policyReasons: [],
          },
        ],
      }
    }
    try {
      return tripDetailFromDto(await this.api.request<TripDetailDto>(tripPath(tripId), { authenticated: true }))
    } catch (error) {
      return demoFallback(error, () => {
        const trip = demoTrips.find((t) => t.id === tripId) ?? demoTrips[0]
        return {
          trip,
          total: '1385.00',
          expenses: [
            {
              id: 'exp-1',
              date: '2026-10-22',
              categoryName: 'Hospedagem',
              amount: '890.00',
              policyStatus: 'conforme',
              policyReasons: [],
            },
            {
              id: 'exp-2',
              date: '2026-10-23',
              categoryName: 'Alimentação',
              amount: '310.00',
              policyStatus: 'conforme',
              policyReasons: [],
            },
          ],
        }
      })
    }
  }

  async listTeamMembers() {
    if (isDemoSession()) {
      return [...DEMO_USERS]
    }
    try {
      return (await this.api.request<TeamMemberDto[]>('/users', { authenticated: true })).map(teamMemberFromDto)
    } catch (error) {
      return demoFallback(error, () => {
        return [...DEMO_USERS]
      })
    }
  }

  async approveTrip(tripId: string): Promise<Trip> {
    if (isDemoSession()) {
      const trip = demoTrips.find((t) => t.id === tripId)
      if (trip) trip.status = 'aprovada'
      return trip ?? { ...demoTrips[0], status: 'aprovada' }
    }
    try {
      return tripFromDto(await this.api.request<TripDto>(`${tripPath(tripId)}/approve`, { method: 'POST', authenticated: true }))
    } catch (error) {
      return demoFallback(error, () => {
        const trip = demoTrips.find((t) => t.id === tripId)
        if (trip) trip.status = 'aprovada'
        return trip ?? { ...demoTrips[0], status: 'aprovada' }
      })
    }
  }

  async rejectTrip(tripId: string, rawReason: string): Promise<Trip> {
    const validated = validateRejectionReason(rawReason)
    if (!validated.ok) throw new Error(validated.message)
    const reason = validated.reason
    if (isDemoSession()) {
      const trip = demoTrips.find((t) => t.id === tripId)
      if (trip) trip.status = 'rejeitada'
      return trip ?? { ...demoTrips[0], status: 'rejeitada' }
    }
    try {
      return tripFromDto(await this.api.request<TripDto>(`${tripPath(tripId)}/reject`, {
        method: 'POST',
        authenticated: true,
        body: JSON.stringify({ reason }),
      }))
    } catch (error) {
      return demoFallback(error, () => {
        const trip = demoTrips.find((t) => t.id === tripId)
        if (trip) trip.status = 'rejeitada'
        return trip ?? { ...demoTrips[0], status: 'rejeitada' }
      })
    }
  }

  getTripReview(tripId: string) {
    return this.api.request<TripReviewDto>(tripPath(tripId), { authenticated: true })
  }

  getExpenseOcr(expenseId: string) {
    return this.api.request<OcrResultDto>(`/expenses/${encodeURIComponent(expenseId)}/ocr`, { authenticated: true })
  }

  async readReceiptUrl(objectKey: string) {
    const result = await this.api.request<{ read_url: string }>('/uploads/receipts/read', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ object_key: objectKey }),
    })
    if (!result.read_url || !/^https?:\/\//.test(result.read_url)) {
      throw new Error('O comprovante está indisponível. Tente novamente.')
    }
    return result.read_url
  }

  async decideExpense(expenseId: string, decision: 'approve' | 'reject', rawReason = '') {
    let body: { body: string } | undefined
    if (decision === 'reject') {
      const validated = validateRejectionReason(rawReason)
      if (!validated.ok) throw new Error(validated.message)
      body = { body: JSON.stringify({ reason: validated.reason }) }
    }
    try {
      return await this.api.request<ExpenseDecisionResultDto>(`/expenses/${encodeURIComponent(expenseId)}/${decision}`, {
        method: 'POST',
        authenticated: true,
        ...body,
      })
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
        throw new Error('O serviço de aprovação ainda não está disponível neste ambiente. A decisão não foi salva.', { cause: error })
      }
      throw error
    }
  }

  // `from`/`to` em AAAA-MM; vazio usa os últimos 6 meses.
  getManagerDashboard(from = '', to = '') {
    const query = new URLSearchParams(Object.entries({ from, to }).filter(([, value]) => value))
    return this.api.request<ManagerDashboardData>(
      `/analytics/dashboard${query.size ? `?${query}` : ''}`,
      { authenticated: true },
    )
  }
}

export const approvalService: ApprovalService = new HttpApprovalService()
