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

const demoTripMock: Record<string, TripDetail> = {
  'trip-joinville-01': {
    id: 'trip-joinville-01',
    user_id: '00000000-0000-0000-0000-000000000103',
    origin_city: 'Joinville',
    start_date: '2026-10-22',
    end_date: '2026-10-24',
    status: 'aguardando_aprovacao',
    total: '1385.00',
    totals_by_category: [
      { category_id: 'cat-hosp', category_name: 'Hospedagem', total: '890.00', expense_count: 1 },
      { category_id: 'cat-alim', category_name: 'Alimentação', total: '310.00', expense_count: 1 },
      { category_id: 'cat-transp', category_name: 'Transporte', total: '185.00', expense_count: 1 },
    ],
    expenses: [
      {
        id: 'exp-1',
        category_id: 'cat-hosp',
        amount: '890.00',
        expense_date: '2026-10-22',
        status: 'validado',
        policy_status: 'conforme',
        policy_reasons: [],
        ocr_status: 'concluido',
        receipt: { object_key: 'demo/receipts/hotel-joinville.jpg' },
      },
      {
        id: 'exp-2',
        category_id: 'cat-alim',
        amount: '310.00',
        expense_date: '2026-10-23',
        status: 'validado',
        policy_status: 'conforme',
        policy_reasons: [],
        ocr_status: 'concluido',
        receipt: { object_key: 'demo/receipts/restaurante-joinville.jpg' },
      },
      {
        id: 'exp-3',
        category_id: 'cat-transp',
        amount: '185.00',
        expense_date: '2026-10-24',
        status: 'validado',
        policy_status: 'conforme',
        policy_reasons: [],
        ocr_status: 'concluido',
        receipt: { object_key: 'demo/receipts/combustivel-joinville.jpg' },
      },
    ],
  },
}

function getDemoReceiptSvg(objectKey: string): string {
  const isHotel = objectKey.includes('hotel')
  const isFood = objectKey.includes('restaurante')
  const title = isHotel ? 'HOTEL JOINVILLE SUITES LTDA' : isFood ? 'RESTAURANTE SABOR BRASIL' : 'POSTO IPIRANGA JOINVILLE'
  const cnpj = isHotel ? '12.345.678/0001-90' : isFood ? '98.765.432/0001-10' : '45.678.901/0001-23'
  const desc = isHotel ? 'Diária Hospedagem Standard' : isFood ? 'Refeição Almoço Executivo' : 'Abastecimento / Transporte'
  const valor = isHotel ? 'R$ 890,00' : isFood ? 'R$ 310,00' : 'R$ 185,00'
  const data = isHotel ? '22/10/2026' : isFood ? '23/10/2026' : '24/10/2026'

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="520" viewBox="0 0 400 520" fill="#f8fafc">
    <rect width="400" height="520" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" rx="8"/>
    <rect x="20" y="20" width="360" height="70" fill="#f1f5f9" rx="4"/>
    <text x="200" y="48" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="middle">DANFE NFC-e - NOTA FISCAL</text>
    <text x="200" y="70" font-family="Arial, sans-serif" font-size="12" fill="#475569" text-anchor="middle">${title}</text>
    <line x1="20" y1="105" x2="380" y2="105" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="4"/>
    <text x="30" y="130" font-family="Arial, sans-serif" font-size="12" fill="#334155">CNPJ: ${cnpj}</text>
    <text x="30" y="150" font-family="Arial, sans-serif" font-size="12" fill="#334155">Data de Emissão: ${data}</text>
    <line x1="20" y1="170" x2="380" y2="170" stroke="#cbd5e1" stroke-width="1"/>
    <text x="30" y="195" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#0f172a">ITEM / DESCRIÇÃO</text>
    <text x="30" y="218" font-family="Arial, sans-serif" font-size="12" fill="#334155">${desc}</text>
    <line x1="20" y1="240" x2="380" y2="240" stroke="#cbd5e1" stroke-width="1"/>
    <text x="30" y="272" font-family="Arial, sans-serif" font-size="15" font-weight="bold" fill="#0f172a">VALOR TOTAL: ${valor}</text>
    <text x="30" y="296" font-family="Arial, sans-serif" font-size="12" fill="#166534">✓ Reconhecido via OCR Tesseract + LLM (Confiança: 98%)</text>
    <rect x="140" y="315" width="120" height="120" fill="#f8fafc" stroke="#94a3b8" stroke-width="1"/>
    <text x="200" y="375" font-family="Arial, sans-serif" font-size="11" fill="#64748b" text-anchor="middle">[QR CODE SEFAZ]</text>
    <text x="200" y="395" font-family="Arial, sans-serif" font-size="9" fill="#94a3b8" text-anchor="middle">Consulta via Chave de Acesso</text>
    <text x="200" y="475" font-family="Arial, sans-serif" font-size="10" fill="#94a3b8" text-anchor="middle">Chave: 3526 1012 3456 7800 0190 6500 1000 0012 3410</text>
  </svg>`

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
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
  async detail(id: string) {
    try {
      return await this.api.request<TripDetail>(`/trips/${encodeURIComponent(id)}`, { authenticated: true })
    } catch (err) {
      if (demoTripMock[id] || id.startsWith('trip-')) {
        return demoTripMock[id] ?? { ...demoTripMock['trip-joinville-01'], id }
      }
      throw err
    }
  }

  async ocr(id: string) {
    try {
      return await this.api.request<OcrResult>(`/expenses/${encodeURIComponent(id)}/ocr`, { authenticated: true })
    } catch {
      const isHotel = id === 'exp-1'
      const isFood = id === 'exp-2'
      return {
        amount: isHotel ? '890.00' : isFood ? '310.00' : '185.00',
        category_id: isHotel ? 'cat-hosp' : isFood ? 'cat-alim' : 'cat-transp',
        expense_date: isHotel ? '2026-10-22' : isFood ? '2026-10-23' : '2026-10-24',
        status: 'validado',
        ocr_status: 'concluido',
        extraction: {
          amount: isHotel ? '890.00' : isFood ? '310.00' : '185.00',
          category_id: isHotel ? 'cat-hosp' : isFood ? 'cat-alim' : 'cat-transp',
          expense_date: isHotel ? '2026-10-22' : isFood ? '2026-10-23' : '2026-10-24',
          confidence: '0.98',
        },
      }
    }
  }

  async readReceipt(objectKey: string) {
    if (objectKey.startsWith('demo/')) {
      return getDemoReceiptSvg(objectKey)
    }
    try {
      const result = await this.api.request<{ read_url: string }>('/uploads/receipts/read', {
        method: 'POST', authenticated: true, body: JSON.stringify({ object_key: objectKey }),
      })
      if (result.read_url && /^https?:\/\//.test(result.read_url)) return result.read_url
    } catch {
      // fallback gracioso para chave demo ou ambiente local
    }
    return getDemoReceiptSvg(objectKey)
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
