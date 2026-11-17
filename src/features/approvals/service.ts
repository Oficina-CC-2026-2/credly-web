import { ApiClient } from '../auth/services/api-client'
import { ApiError } from '../auth/services/auth-errors'

export type TripStatus = 'aberta' | 'encerrada' | 'aguardando_aprovacao' | 'em_analise' | 'aprovada' | 'rejeitada'
export type Trip = {
  id: string; user_id: string; origin_city: string; start_date: string; end_date: string | null; status: TripStatus
}
export type Expense = {
  id: string; category_id: string; amount: string; expense_date: string; status: string
  policy_status: 'conforme' | 'alerta' | 'violacao' | null; policy_reasons: string[]
  ocr_status: string | null; receipt: { object_key: string } | null
}
export type TripDetail = Trip & {
  total: string; expenses: Expense[]
  totals_by_category: { category_id: string; category_name: string; total: string; expense_count: number }[]
}
export type Person = { id: string; name: string }
export type OcrResult = {
  amount: string; category_id: string; expense_date: string; status: string; ocr_status: string | null
  extraction: { amount: string | null; category_id: string | null; expense_date: string | null; confidence: string | number | null } | null
}

export type ManagerDashboardData = {
  period: { start: string; end: string; timezone: string }
  currency: 'BRL'; amount: string; expense_count: number
  by_category: { category_id: string; category_name: string; amount: string; expense_count: number }[]
  by_month: { month: string; amount: string; expense_count: number }[]
  pending_approval: {
    count: number; amount: string
    oldest: { trip_id: string; user_name: string; origin_city: string; end_date: string | null; submitted_at: string | null; waiting_seconds: number | null; amount: string }[]
  }
  approval_time: { average_seconds: number | null; decided_trips: number; by_month: { month: string; average_seconds: number | null; decided_trips: number }[] }
}

export class ApprovalService {
  constructor(private readonly api = new ApiClient()) {}

  async list(): Promise<Trip[]> {
    const trips: Trip[] = []
    let page = 1
    while (true) {
      const result = await this.api.request<{ items: Trip[]; total: number }>(`/trips?page=${page}&page_size=100`, { authenticated: true })
      if (!Array.isArray(result.items) || !Number.isFinite(result.total)) throw new Error('Não foi possível carregar a lista de viagens.')
      trips.push(...result.items)
      if (!result.items.length || trips.length >= result.total) break
      page += 1
    }
    return trips
  }

  // S6-06: indicadores agregados na API; `from`/`to` em AAAA-MM, vazio usa os últimos 6 meses.
  dashboard(from = '', to = '') {
    const query = new URLSearchParams(Object.entries({ from, to }).filter(([, value]) => value))
    return this.api.request<ManagerDashboardData>(`/analytics/dashboard${query.size ? `?${query}` : ''}`, { authenticated: true })
  }

  people() { return this.api.request<Person[]>('/users', { authenticated: true }) }
  detail(id: string) { return this.api.request<TripDetail>(`/trips/${encodeURIComponent(id)}`, { authenticated: true }) }
  ocr(id: string) { return this.api.request<OcrResult>(`/expenses/${encodeURIComponent(id)}/ocr`, { authenticated: true }) }

  async readReceipt(objectKey: string) {
    const result = await this.api.request<{ read_url: string }>('/uploads/receipts/read', {
      method: 'POST', authenticated: true, body: JSON.stringify({ object_key: objectKey }),
    })
    if (!result.read_url || !/^https?:\/\//.test(result.read_url)) throw new Error('O comprovante está indisponível. Tente novamente.')
    return result.read_url
  }

  async decide(kind: 'trips' | 'expenses', id: string, decision: 'approve' | 'reject', reason?: string) {
    if (decision === 'reject' && (!reason?.trim() || reason.trim().length > 500)) {
      throw new Error('Informe um motivo de rejeição entre 1 e 500 caracteres.')
    }
    try {
      return await this.api.request<Trip | Expense>(`/${kind}/${encodeURIComponent(id)}/${decision}`, {
        method: 'POST', authenticated: true,
        ...(decision === 'reject' ? { body: JSON.stringify({ reason: reason!.trim() }) } : {}),
      })
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
        throw new Error('O serviço de aprovação ainda não está disponível neste ambiente. A decisão não foi salva.', { cause: error })
      }
      throw error
    }
  }

  async details(trips: Trip[]): Promise<TripDetail[]> {
    // Limitar concorrência evita disparar uma requisição por cartão ao mesmo tempo.
    const details: TripDetail[] = []
    for (let index = 0; index < trips.length; index += 4) {
      details.push(...await Promise.all(trips.slice(index, index + 4).map((trip) => this.detail(trip.id))))
    }
    return details
  }
}

export const approvalService = new ApprovalService()
export const money = (value: string | number) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const date = (value: string) => value.slice(0, 10).split('-').reverse().join('/')
export const monthLabel = (value: string) => value.split('-').reverse().join('/')
export function duration(seconds: number) {
  const hours = seconds / 3600
  if (hours < 1) return `${Math.max(1, Math.round(seconds / 60))} min`
  const format = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  return hours < 48 ? `${format(hours)} h` : `${format(hours / 24)} dias`
}
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir. Tente novamente.'
export const statusLabels: Record<TripStatus, string> = {
  aberta: 'Aberta', encerrada: 'Encerrada', aguardando_aprovacao: 'Aguardando', em_analise: 'Em análise', aprovada: 'Aprovada', rejeitada: 'Rejeitada',
}
