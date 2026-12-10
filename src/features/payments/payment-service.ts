import { ApiClient } from '../auth/services/api-client'
import type { DownloadedFile } from '../../lib/download-file'
import {
  batchFromDto,
  tripPaymentFromDto,
  type BatchDto,
  type BatchListDto,
  type BatchStatusFilter,
  type ExportOptions,
  type Page,
  type PaymentBatch,
  type PaymentStatus,
  type TripPayment,
  type TripPaymentDto,
  type TripPaymentListDto,
} from './types'

export type TripPaymentFilters = { paymentStatus?: PaymentStatus; page?: number; pageSize?: number }
export type BatchFilters = { status?: BatchStatusFilter; page?: number; pageSize?: number }
export type MarkPaidInput = {
  // Obrigatório: 1 a 200 caracteres, sem espaços nas pontas.
  reference: string
  // Instante ISO com fuso e não futuro; sem ele, a API usa "agora".
  paidAt?: string
}

export const PAYMENT_REFERENCE_MAX = 200
export const PAYMENT_FAILURE_REASON_MAX = 500
export const BATCH_TRIP_LIMIT = 100
// Quantas páginas de GET /payments/trips o índice de situação percorre (100 viagens por página).
export const PAYMENT_INDEX_MAX_PAGES = 5

export interface PaymentService {
  // GET /payments/trips: viagens aprovadas com a situação de pagamento (admin e financeiro: o tenant).
  listTrips(filters?: TripPaymentFilters): Promise<Page<TripPayment>>
  // GET /payments/trips/{id}: 404 se não existe, 409 se a viagem ainda não foi aprovada.
  getTripPayment(tripId: string): Promise<TripPayment>
  // Situação de pagamento por viagem, para marcar telas de aprovação e visão geral sem uma chamada
  // por viagem. Percorre até PAYMENT_INDEX_MAX_PAGES páginas (as aprovadas mais recentes).
  loadPaymentIndex(): Promise<ReadonlyMap<string, TripPayment>>
  listBatches(filters?: BatchFilters): Promise<Page<PaymentBatch>>
  getBatch(batchId: string): Promise<PaymentBatch>
  // Só financeiro. 403: lote com viagem do próprio financeiro; 409: viagem indisponível.
  createBatch(tripIds: readonly string[]): Promise<PaymentBatch>
  // Só financeiro. 409: lote já finalizado.
  markPaid(batchId: string, input: MarkPaidInput): Promise<PaymentBatch>
  markFailed(batchId: string, reason: string): Promise<PaymentBatch>
  // admin e financeiro.
  exportAccounting(options: ExportOptions): Promise<DownloadedFile>
}

type PaymentApi = Pick<ApiClient, 'request' | 'download'>

const batchPath = (batchId: string) => `/payments/batches/${encodeURIComponent(batchId)}`

export function validateExportOptions(options: ExportOptions): string | null {
  if (!options.startDate || !options.endDate) return 'Informe o período da exportação.'
  if (options.startDate > options.endDate) return 'A data inicial não pode ser depois da final.'
  if (options.format === 'csv') {
    const { separator, decimalSeparator } = options
    if ([...separator].length !== 1) return 'O separador de colunas deve ter exatamente um caractere.'
    if (/[\p{L}\p{N}"'\r\n]/u.test(separator)) return 'O separador não pode ser letra, número, aspas nem quebra de linha.'
    if (separator === decimalSeparator) return 'O separador de colunas não pode ser igual ao separador decimal.'
  }
  return null
}

export function exportQuery(options: ExportOptions): string {
  const params = new URLSearchParams({
    start_date: options.startDate,
    end_date: options.endDate,
    format: options.format,
  })
  if (options.format === 'csv') {
    params.set('separator', options.separator)
    params.set('decimal_separator', options.decimalSeparator)
    params.set('bom', String(options.bom))
  }
  if (options.paymentStatus) params.set('payment_status', options.paymentStatus)
  return params.toString()
}

// Sem fallback de demonstração: 403, 404, 409, 422 e 503 chegam à tela com o `detail` da API.
export class HttpPaymentService implements PaymentService {
  constructor(private readonly api: PaymentApi = new ApiClient()) {}

  async listTrips({ paymentStatus, page = 1, pageSize = 20 }: TripPaymentFilters = {}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
    if (paymentStatus) params.set('payment_status', paymentStatus)
    const response = await this.api.request<TripPaymentListDto>(`/payments/trips?${params}`, { authenticated: true })
    return { items: response.items.map(tripPaymentFromDto), page: response.page, pageSize: response.page_size, total: response.total }
  }

  async getTripPayment(tripId: string) {
    return tripPaymentFromDto(await this.api.request<TripPaymentDto>(`/payments/trips/${encodeURIComponent(tripId)}`, { authenticated: true }))
  }

  async loadPaymentIndex() {
    const index = new Map<string, TripPayment>()
    for (let page = 1; page <= PAYMENT_INDEX_MAX_PAGES; page += 1) {
      const result = await this.listTrips({ page, pageSize: 100 })
      for (const item of result.items) index.set(item.tripId, item)
      if (page * result.pageSize >= result.total) break
    }
    return index
  }

  async listBatches({ status, page = 1, pageSize = 20 }: BatchFilters = {}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
    if (status) params.set('status', status)
    const response = await this.api.request<BatchListDto>(`/payments/batches?${params}`, { authenticated: true })
    return { items: response.items.map(batchFromDto), page: response.page, pageSize: response.page_size, total: response.total }
  }

  async getBatch(batchId: string) {
    return batchFromDto(await this.api.request<BatchDto>(batchPath(batchId), { authenticated: true }))
  }

  async createBatch(tripIds: readonly string[]) {
    const ids = [...new Set(tripIds)]
    if (ids.length === 0) throw new Error('Selecione ao menos uma viagem.')
    if (ids.length > BATCH_TRIP_LIMIT) throw new Error(`Selecione no máximo ${BATCH_TRIP_LIMIT} viagens por lote.`)
    return batchFromDto(await this.api.request<BatchDto>('/payments/batches', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ trip_ids: ids }),
    }))
  }

  async markPaid(batchId: string, { reference, paidAt }: MarkPaidInput) {
    const ref = reference.trim()
    if (!ref) throw new Error('Informe a referência do pagamento.')
    if (ref.length > PAYMENT_REFERENCE_MAX) throw new Error(`A referência pode ter no máximo ${PAYMENT_REFERENCE_MAX} caracteres.`)
    return batchFromDto(await this.api.request<BatchDto>(`${batchPath(batchId)}/paid`, {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ reference: ref, ...(paidAt ? { paid_at: paidAt } : {}) }),
    }))
  }

  async markFailed(batchId: string, rawReason: string) {
    const reason = rawReason.trim()
    if (!reason) throw new Error('Informe o motivo da falha.')
    if (reason.length > PAYMENT_FAILURE_REASON_MAX) throw new Error(`O motivo pode ter no máximo ${PAYMENT_FAILURE_REASON_MAX} caracteres.`)
    return batchFromDto(await this.api.request<BatchDto>(`${batchPath(batchId)}/failed`, {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ reason }),
    }))
  }

  async exportAccounting(options: ExportOptions) {
    const invalid = validateExportOptions(options)
    if (invalid) throw new Error(invalid)
    return this.api.download(`/payments/accounting-export?${exportQuery(options)}`, { authenticated: true, timeoutMs: 120_000 })
  }
}

export const paymentService: PaymentService = new HttpPaymentService()
