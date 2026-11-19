import { ApiClient } from '../../auth/services/api-client'
import { tripFromDto, type Trip, type TripDto, type TripListDto, type TripStatus } from '../../approvals/types'

export type TripFilters = {
  status?: TripStatus
  // Datas de início da viagem (AAAA-MM-DD, inclusivas).
  from?: string
  to?: string
  userId?: string
  page?: number
  pageSize?: number
}

export type TripPage = { items: Trip[]; page: number; pageSize: number; total: number }

export interface TripService {
  listTrips(filters?: TripFilters): Promise<TripPage>
  reopenTrip(tripId: string): Promise<Trip>
}

type TripApi = Pick<ApiClient, 'request'>

// Sem fallback de demonstração: 403 (só o dono reabre), 404, 409 (não está rejeitada) e 503
// (trilha de auditoria fora do ar) chegam à tela com o `detail` do backend.
export class HttpTripService implements TripService {
  constructor(private readonly api: TripApi = new ApiClient()) {}

  async listTrips({ status, from, to, userId, page = 1, pageSize = 20 }: TripFilters = {}) {
    const params = new URLSearchParams({ limit: String(pageSize), offset: String((page - 1) * pageSize) })
    if (status) params.set('status', status)
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    if (userId) params.set('user_id', userId)
    const response = await this.api.request<TripListDto>(`/trips?${params}`, { authenticated: true })
    return {
      items: response.items.map(tripFromDto),
      page: response.page,
      pageSize: response.page_size,
      total: response.total,
    }
  }

  async reopenTrip(tripId: string) {
    return tripFromDto(await this.api.request<TripDto>(`/trips/${encodeURIComponent(tripId)}/reopen`, {
      method: 'POST',
      authenticated: true,
    }))
  }
}

export const tripService: TripService = new HttpTripService()
