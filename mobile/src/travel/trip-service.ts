import { MobileApiClient, mobileApiClient } from '../auth/api-client'

export type TripSummary = {
  id: string
  origin_city: string
  start_date: string
  status: 'aberta' | 'encerrada'
}

export interface TripService {
  list(): Promise<TripSummary[]>
}

export class HttpTripService implements TripService {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}

  async list() {
    const trips = await this.api.request<TripSummary[]>('/trips', { authenticated: true })
    if (!Array.isArray(trips)) throw new Error('A API retornou viagens em formato inválido.')
    return trips.filter((trip) => trip.id && trip.origin_city && trip.start_date && trip.status === 'aberta')
  }
}

export const tripService = new HttpTripService()
