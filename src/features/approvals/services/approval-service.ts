import { ApiClient } from '../../auth/services/api-client'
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

// Maior page_size aceito por GET /trips no credly-server.
const PAGE_SIZE = 100

const tripPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}`

export class HttpApprovalService implements ApprovalService {
  constructor(private readonly api: ApprovalApi = new ApiClient()) {}

  // GET /trips pagina por offset: uma viagem criada durante a leitura empurra
  // itens para a página seguinte, por isso o resultado é deduplicado por id.
  async listTrips() {
    const trips = new Map<string, Trip>()
    for (let page = 1; ; page += 1) {
      const response = await this.api.request<TripListDto>(`/trips?page=${page}&page_size=${PAGE_SIZE}`, { authenticated: true })
      const before = trips.size
      for (const dto of response.items) trips.set(dto.id, tripFromDto(dto))
      // para quando já tem todas, ou quando a página não trouxe nenhuma viagem nova
      // (página vazia, ou backend que ignora o número da página)
      if (trips.size >= response.total || trips.size === before) {
        return [...trips.values()]
      }
    }
  }

  async getTripDetail(tripId: string) {
    return tripDetailFromDto(await this.api.request<TripDetailDto>(tripPath(tripId), { authenticated: true }))
  }

  async listTeamMembers() {
    return (await this.api.request<TeamMemberDto[]>('/users', { authenticated: true })).map(teamMemberFromDto)
  }

  async approveTrip(tripId: string) {
    return tripFromDto(await this.api.request<TripDto>(`${tripPath(tripId)}/approve`, { method: 'POST', authenticated: true }))
  }

  async rejectTrip(tripId: string, reason: string) {
    return tripFromDto(await this.api.request<TripDto>(`${tripPath(tripId)}/reject`, {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ reason }),
    }))
  }
}

export const approvalService: ApprovalService = new HttpApprovalService()
