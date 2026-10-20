import { MobileApiClient, mobileApiClient } from '../auth/api-client'
import type { components } from '../api/generated'

export type TripSummary = Pick<components['schemas']['TripResponse'], 'id' | 'origin_city' | 'start_date' | 'status'>
export interface TripService { list(): Promise<TripSummary[]> }

export class HttpTripService implements TripService {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}

  async list(): Promise<TripSummary[]> {
    const items: TripSummary[] = []
    const ids = new Set<string>()
    // A API pagina todas as viagens, inclusive encerradas. Não filtre somente a primeira página.
    for (let page = 1; ; page += 1) {
      const response = await this.api.request<components['schemas']['TripListResponse']>(
        `/trips?page=${page}&page_size=100`, { authenticated: true },
      )
      if (!response || !Array.isArray(response.items) || response.page !== page ||
          !Number.isInteger(response.total) || response.total < 0 ||
          !Number.isInteger(response.page_size) || response.page_size < 1 || response.page_size > 100) {
        throw new Error('A API retornou viagens em formato inválido.')
      }
      let added = 0
      for (const trip of response.items) {
        if (!trip || !trip.id || !trip.origin_city || !trip.start_date || !['aberta', 'encerrada'].includes(trip.status)) {
          throw new Error('A API retornou uma viagem inválida.')
        }
        if (!ids.has(trip.id)) { ids.add(trip.id); added += 1; if (trip.status === 'aberta') items.push(trip) }
      }
      if (page * response.page_size >= response.total) return items
      // Evite loop se o servidor ignorar o parâmetro ou devolver página vazia/repetida.
      if (!added || !response.items.length) throw new Error('A paginação de viagens retornada pela API é inconsistente.')
    }
  }
}
export const tripService = new HttpTripService()
