import type {
  ApiCategoryTotal, ApiExpense, ApiTrip, ApiTripCloseRequest, ApiTripClosed, ApiTripCreate,
  ApiTripDetail, ApiTripList, ApiTripReopened, ApiTripStatus,
} from '../api/contract'
import { MobileApiClient, mobileApiClient } from '../auth/api-client'

/** Valores de `TripStatus` do backend (`encerrada` é legado). */
export type TripStatus = ApiTripStatus

/** Dados da decisão do gestor, devolvidos em todas as respostas de viagem. */
export type TripDecision = Pick<ApiTrip, 'rejection_reason' | 'submitted_at' | 'decided_at' | 'decided_by'>

export type TripSummary = TripDecision
  & Pick<ApiTrip, 'id' | 'origin_city' | 'start_date' | 'status'>
  & Partial<Pick<ApiTrip, 'end_date'>>

export type TripExpenseItem = Pick<
  ApiExpense,
  'id' | 'trip_id' | 'category_id' | 'amount' | 'expense_date' | 'status' | 'policy_status' | 'policy_reasons'
> & {
  /** Cópia de `receipt.ocr_status` na raiz; o contrato a deixa opcional e `get()` normaliza para `null` sem nota. */
  ocr_status: NonNullable<ApiExpense['ocr_status']> | null
  receipt?: ApiExpense['receipt']
}

export type CategoryTotal = ApiCategoryTotal

export type TripDetail = TripDecision
  & Pick<ApiTripDetail, 'id' | 'origin_city' | 'start_date' | 'status' | 'total'>
  & Partial<Pick<ApiTripDetail, 'end_date'>>
  & {
    expenses: TripExpenseItem[]
    totals_by_category: CategoryTotal[]
  }

export type TripCloseSummary = ApiTripClosed['summary']

export type TripCloseResult = Pick<ApiTripClosed, 'id' | 'origin_city' | 'start_date' | 'end_date' | 'status' | 'summary'>

export type TripCreateInput = {
  origin_city: string
  start_date: string
  /** UUID estável da tentativa de abrir esta viagem (a fila offline o mantém entre reenvios). */
  idempotencyKey?: string
}

/**
 * `POST /trips` aceita `idempotency_key` (UUID): a repetição com a mesma chave e os mesmos dados
 * responde 200 com a mesma viagem, então o reenvio da fila offline não duplica a viagem quando a
 * resposta da primeira tentativa se perdeu. A constante e o tipo abaixo quebram o typecheck se o
 * campo sair do contrato gerado.
 */
const TRIP_IDEMPOTENCY_KEY_IN_CONTRACT = true as const
type TripCreateAcceptsKey = 'idempotency_key' extends keyof ApiTripCreate ? true : false
export const tripIdempotencyWired: TripCreateAcceptsKey = TRIP_IDEMPOTENCY_KEY_IN_CONTRACT

function withTripIdempotencyKey(body: ApiTripCreate, key: string | undefined): ApiTripCreate {
  if (!TRIP_IDEMPOTENCY_KEY_IN_CONTRACT || !key) return body
  return { ...body, idempotency_key: key }
}

export interface TripService {
  list(): Promise<TripSummary[]>
  create(input: TripCreateInput): Promise<TripSummary>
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
      // O contrato devolve `ApiTripList`; o array puro é um formato antigo tolerado.
      const response = await this.api.request<ApiTripList | ApiTrip[]>(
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

  async create(input: TripCreateInput): Promise<TripSummary> {
    const trimmedCity = input.origin_city.trim()
    if (!trimmedCity) throw new Error('Informe a cidade de origem da viagem.')
    if (!input.start_date) throw new Error('Informe a data de início da viagem.')

    const body = withTripIdempotencyKey({ origin_city: trimmedCity, start_date: input.start_date }, input.idempotencyKey)
    const trip = await this.api.request<ApiTrip>('/trips', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify(body),
    })
    if (!trip || !trip.id || !trip.origin_city) {
      throw new Error('A API retornou uma viagem criada em formato inválido.')
    }
    return trip
  }

  async get(tripId: string): Promise<TripDetail> {
    const detail = await this.api.request<ApiTripDetail>(`/trips/${encodeURIComponent(tripId)}`, {
      authenticated: true,
    })
    if (!detail || !detail.id || !detail.origin_city || !Array.isArray(detail.expenses)) {
      throw new Error('A API retornou detalhes da viagem em formato inválido.')
    }
    return {
      ...detail,
      expenses: detail.expenses.map((expense) => ({
        ...expense,
        ocr_status: expense.ocr_status ?? expense.receipt?.ocr_status ?? null,
      })),
    }
  }

  async close(tripId: string, endDate?: string): Promise<TripCloseResult> {
    const body: ApiTripCloseRequest = endDate ? { end_date: endDate } : {}
    const result = await this.api.request<ApiTripClosed>(
      `/trips/${encodeURIComponent(tripId)}/close`,
      {
        method: 'PATCH',
        authenticated: true,
        body: JSON.stringify(body),
      },
    )
    if (!result || !result.id || !['encerrada', 'aguardando_aprovacao'].includes(result.status)) {
      throw new Error('A API não confirmou o encerramento da viagem.')
    }
    return result
  }

  async reopen(tripId: string): Promise<TripSummary> {
    const trip = await this.api.request<ApiTripReopened>(`/trips/${encodeURIComponent(tripId)}/reopen`, {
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
