import { MobileApiClient, mobileApiClient } from '../auth/api-client'

/** Valores de `TripStatus` do backend (`encerrada` é legado). */
export type TripStatus = 'aberta' | 'encerrada' | 'aguardando_aprovacao' | 'aprovada' | 'rejeitada'

/** Dados da decisão do gestor, devolvidos em todas as respostas de viagem. */
export type TripDecision = {
  rejection_reason?: string | null
  submitted_at?: string | null
  decided_at?: string | null
  decided_by?: { id: string; name: string } | null
}

export type TripSummary = TripDecision & {
  id: string
  origin_city: string
  start_date: string
  end_date?: string | null
  status: TripStatus
}

export type TripExpenseItem = {
  id: string
  trip_id: string
  category_id: string
  amount: string
  expense_date: string
  status: string
  policy_status: 'conforme' | 'alerta' | 'violacao' | null
  policy_reasons: string[]
  ocr_status: string | null
  receipt?: {
    id: string
    object_key: string
    ocr_status: string
  } | null
}

export type CategoryTotal = {
  category_id: string
  category_name: string
  total: string
  expense_count: number
}

export type TripDetail = TripDecision & {
  id: string
  origin_city: string
  start_date: string
  end_date?: string | null
  status: TripStatus
  expenses: TripExpenseItem[]
  totals_by_category: CategoryTotal[]
  total: string
}

export type TripCloseSummary = {
  total: string
  expense_count: number
  totals_by_category: CategoryTotal[]
  closed_at: string
}

export type TripCloseResult = {
  id: string
  origin_city: string
  start_date: string
  end_date: string
  status: 'encerrada' | 'aguardando_aprovacao'
  summary: TripCloseSummary
}

export interface TripService {
  list(): Promise<TripSummary[]>
  create(input: { origin_city: string; start_date: string }): Promise<TripSummary>
  get(tripId: string): Promise<TripDetail>
  close(tripId: string, endDate?: string): Promise<TripCloseResult>
  /** POST /trips/{id}/reopen: só o dono reabre uma viagem rejeitada (409 nos demais status). */
  reopen(tripId: string): Promise<TripSummary>
}

export class HttpTripService implements TripService {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}

  async list(): Promise<TripSummary[]> {
    const byId = new Map<string, TripSummary>()
    let page = 1
    while (true) {
      const response = await this.api.request<TripSummary[] | { items: TripSummary[]; total: number }>(
        `/trips?page=${page}&page_size=100`, { authenticated: true },
      )
      const items = Array.isArray(response) ? response : response?.items
      if (!Array.isArray(items) || (!Array.isArray(response) && !Number.isFinite(response.total))) throw new Error('A API retornou viagens em formato inválido.')
      const before = byId.size
      for (const trip of items) if (trip && trip.id && trip.origin_city && trip.start_date) byId.set(trip.id, trip)
      if (Array.isArray(response) || items.length === 0 || byId.size >= response.total) break
      // Página sem nenhuma viagem nova: o servidor ignorou `page`; não entre em laço nem duplique viagens.
      if (byId.size === before) throw new Error('A API retornou paginação inconsistente de viagens.')
      page += 1
    }
    const trips = [...byId.values()]
    return trips.sort((a, b) => Number(b.status === 'aberta') - Number(a.status === 'aberta') || b.start_date.localeCompare(a.start_date))
  }

  async create(input: { origin_city: string; start_date: string }): Promise<TripSummary> {
    const trimmedCity = input.origin_city.trim()
    if (!trimmedCity) throw new Error('Informe a cidade de origem da viagem.')
    if (!input.start_date) throw new Error('Informe a data de início da viagem.')

    const trip = await this.api.request<TripSummary>('/trips', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({
        origin_city: trimmedCity,
        start_date: input.start_date,
      }),
    })
    if (!trip || !trip.id || !trip.origin_city) {
      throw new Error('A API retornou uma viagem criada em formato inválido.')
    }
    return trip
  }

  async get(tripId: string): Promise<TripDetail> {
    const detail = await this.api.request<TripDetail>(`/trips/${encodeURIComponent(tripId)}`, {
      authenticated: true,
    })
    if (!detail || !detail.id || !detail.origin_city) {
      throw new Error('A API retornou detalhes da viagem em formato inválido.')
    }
    return detail
  }

  async close(tripId: string, endDate?: string): Promise<TripCloseResult> {
    const result = await this.api.request<TripCloseResult>(
      `/trips/${encodeURIComponent(tripId)}/close`,
      {
        method: 'PATCH',
        authenticated: true,
        body: JSON.stringify(endDate ? { end_date: endDate } : {}),
      },
    )
    if (!result || !result.id || !['encerrada', 'aguardando_aprovacao'].includes(result.status)) {
      throw new Error('A API não confirmou o encerramento da viagem.')
    }
    return result
  }

  async reopen(tripId: string): Promise<TripSummary> {
    const trip = await this.api.request<TripSummary>(`/trips/${encodeURIComponent(tripId)}/reopen`, {
      method: 'POST',
      authenticated: true,
    })
    if (!trip || !trip.id || trip.status !== 'aberta') {
      throw new Error('A API não confirmou a reabertura da viagem.')
    }
    return trip
  }
}

export const tripService = new HttpTripService()
