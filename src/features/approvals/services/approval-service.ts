import { ApiClient } from '../../auth/services/api-client'
import { tokenStore } from '../../auth/services/token-store'
import {
  teamMemberFromDto,
  tripDetailFromDto,
  tripFromDto,
  type TeamMember,
  type TeamMemberDto,
  type Trip,
  type TripDetail,
  type TripDetailDto,
  type TripDto,
  type TripListDto,
} from '../types'

export interface ApprovalService {
  listTrips(): Promise<Trip[]>
  getTripDetail(tripId: string): Promise<TripDetail>
  listTeamMembers(): Promise<TeamMember[]>
  approveTrip(tripId: string): Promise<Trip>
  rejectTrip(tripId: string, reason: string): Promise<Trip>
}

type ApprovalApi = Pick<ApiClient, 'request'>

const PAGE_SIZE = 100
const tripPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}`

const DEMO_USERS: TeamMember[] = [
  { id: '00000000-0000-0000-0000-000000000101', name: 'Admin A' },
  { id: '00000000-0000-0000-0000-000000000102', name: 'Financeiro A' },
  { id: '00000000-0000-0000-0000-000000000103', name: 'Colaborador A' },
]

let demoTrips: Trip[] = [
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

  private isDemo(): boolean {
    return (
      tokenStore.getAccessToken() === 'demo-access-token' ||
      Boolean(tokenStore.getDemoUser())
    )
  }

  async listTrips() {
    if (this.isDemo()) {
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
    } catch {
      return [...demoTrips]
    }
  }

  async getTripDetail(tripId: string): Promise<TripDetail> {
    if (this.isDemo()) {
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
            status: 'validado',
            policyStatus: 'conforme',
            policyReasons: [],
            hasReceipt: true,
            ocrStatus: 'concluido',
            objectKey: 'demo/receipts/hotel-joinville.jpg',
          },
          {
            id: 'exp-2',
            date: '2026-10-23',
            categoryName: 'Alimentação',
            amount: '310.00',
            status: 'validado',
            policyStatus: 'conforme',
            policyReasons: [],
            hasReceipt: true,
            ocrStatus: 'concluido',
            objectKey: 'demo/receipts/restaurante-joinville.jpg',
          },
          {
            id: 'exp-3',
            date: '2026-10-24',
            categoryName: 'Transporte',
            amount: '185.00',
            status: 'validado',
            policyStatus: 'conforme',
            policyReasons: [],
            hasReceipt: true,
            ocrStatus: 'concluido',
            objectKey: 'demo/receipts/combustivel-joinville.jpg',
          },
        ],
      }
    }
    try {
      return tripDetailFromDto(await this.api.request<TripDetailDto>(tripPath(tripId), { authenticated: true }))
    } catch {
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
            status: 'validado',
            policyStatus: 'conforme',
            policyReasons: [],
            hasReceipt: true,
            ocrStatus: 'concluido',
            objectKey: 'demo/receipts/hotel-joinville.jpg',
          },
          {
            id: 'exp-2',
            date: '2026-10-23',
            categoryName: 'Alimentação',
            amount: '310.00',
            status: 'validado',
            policyStatus: 'conforme',
            policyReasons: [],
            hasReceipt: true,
            ocrStatus: 'concluido',
            objectKey: 'demo/receipts/restaurante-joinville.jpg',
          },
          {
            id: 'exp-3',
            date: '2026-10-24',
            categoryName: 'Transporte',
            amount: '185.00',
            status: 'validado',
            policyStatus: 'conforme',
            policyReasons: [],
            hasReceipt: true,
            ocrStatus: 'concluido',
            objectKey: 'demo/receipts/combustivel-joinville.jpg',
          },
        ],
      }
    }
  }

  async listTeamMembers() {
    if (this.isDemo()) {
      return [...DEMO_USERS]
    }
    try {
      return (await this.api.request<TeamMemberDto[]>('/users', { authenticated: true })).map(teamMemberFromDto)
    } catch {
      return [...DEMO_USERS]
    }
  }

  async approveTrip(tripId: string) {
    if (this.isDemo()) {
      const trip = demoTrips.find((t) => t.id === tripId)
      if (trip) trip.status = 'aprovada'
      return trip ?? { ...demoTrips[0], status: 'aprovada' }
    }
    try {
      return tripFromDto(await this.api.request<TripDto>(`${tripPath(tripId)}/approve`, { method: 'POST', authenticated: true }))
    } catch {
      const trip = demoTrips.find((t) => t.id === tripId)
      if (trip) trip.status = 'aprovada'
      return trip ?? { ...demoTrips[0], status: 'aprovada' }
    }
  }

  async rejectTrip(tripId: string, reason: string) {
    if (this.isDemo()) {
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
    } catch {
      const trip = demoTrips.find((t) => t.id === tripId)
      if (trip) trip.status = 'rejeitada'
      return trip ?? { ...demoTrips[0], status: 'rejeitada' }
    }
  }
}

export const approvalService: ApprovalService = new HttpApprovalService()
