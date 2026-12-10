// Contratos de credly-server para o ciclo de pagamento depois da aprovação (rotas /payments).
// Valores monetários vêm como texto decimal ("150.50"); datas-hora, em ISO 8601 UTC.

export type PaymentStatus = 'pendente' | 'em_lote' | 'paga' | 'falhou'

export const paymentStatuses: readonly PaymentStatus[] = ['pendente', 'em_lote', 'paga', 'falhou']

export const paymentStatusLabels: Record<PaymentStatus, string> = {
  pendente: 'Pendente',
  em_lote: 'Em lote',
  paga: 'Paga',
  falhou: 'Falhou',
}

export type Page<T> = { items: T[]; page: number; pageSize: number; total: number }

// --- GET /payments/trips e GET /payments/trips/{trip_id} (TripPaymentResponse) ---
export type TripPaymentDto = {
  trip_id: string
  owner_id: string
  owner_name: string
  origin_city: string
  total: string
  approved_at: string | null
  approved_by_user_id: string | null
  approved_by_name: string | null
  payment_status: PaymentStatus
  batch_id: string | null
  batch_status: PaymentStatus | null
  paid_at: string | null
  payment_reference: string | null
  paid_by_user_id: string | null
  paid_by_name: string | null
  failure_reason: string | null
}
export type TripPaymentListDto = { items: TripPaymentDto[]; page: number; page_size: number; total: number }

export type TripPayment = {
  tripId: string
  ownerId: string
  ownerName: string
  originCity: string
  total: string
  approvedAt: string | null
  approvedByName: string | null
  paymentStatus: PaymentStatus
  batchId: string | null
  batchStatus: PaymentStatus | null
  paidAt: string | null
  paymentReference: string | null
  paidByName: string | null
  failureReason: string | null
}

// --- Lotes (BatchResponse) ---
export type BatchTripDto = {
  trip_id: string
  owner_id: string
  owner_name: string
  origin_city: string
  amount: string
  approved_at: string | null
  approved_by_user_id: string | null
  payment_status: PaymentStatus
}
export type BatchDto = {
  id: string
  status: PaymentStatus
  created_by_user_id: string
  created_by_name: string | null
  created_at: string
  total: string
  paid_at: string | null
  payment_reference: string | null
  paid_by_user_id: string | null
  paid_by_name: string | null
  failed_at: string | null
  failure_reason: string | null
  trips: BatchTripDto[]
}
export type BatchListDto = { items: BatchDto[]; page: number; page_size: number; total: number }

export type PaymentBatchTrip = {
  tripId: string
  ownerId: string
  ownerName: string
  originCity: string
  amount: string
  approvedAt: string | null
  paymentStatus: PaymentStatus
}
export type PaymentBatch = {
  id: string
  // em_lote (aguardando pagamento), paga ou falhou.
  status: PaymentStatus
  createdByName: string | null
  createdAt: string
  total: string
  paidAt: string | null
  paymentReference: string | null
  paidByName: string | null
  failedAt: string | null
  failureReason: string | null
  trips: PaymentBatchTrip[]
}

export type BatchStatusFilter = 'em_lote' | 'paga' | 'falhou'
export const batchStatusFilters: readonly BatchStatusFilter[] = ['em_lote', 'paga', 'falhou']

export function tripPaymentFromDto(dto: TripPaymentDto): TripPayment {
  return {
    tripId: dto.trip_id,
    ownerId: dto.owner_id,
    ownerName: dto.owner_name,
    originCity: dto.origin_city,
    total: dto.total,
    approvedAt: dto.approved_at,
    approvedByName: dto.approved_by_name,
    paymentStatus: dto.payment_status,
    batchId: dto.batch_id,
    batchStatus: dto.batch_status,
    paidAt: dto.paid_at,
    paymentReference: dto.payment_reference,
    paidByName: dto.paid_by_name,
    failureReason: dto.failure_reason,
  }
}

export function batchFromDto(dto: BatchDto): PaymentBatch {
  return {
    id: dto.id,
    status: dto.status,
    createdByName: dto.created_by_name,
    createdAt: dto.created_at,
    total: dto.total,
    paidAt: dto.paid_at,
    paymentReference: dto.payment_reference,
    paidByName: dto.paid_by_name,
    failedAt: dto.failed_at,
    failureReason: dto.failure_reason,
    trips: dto.trips.map((trip) => ({
      tripId: trip.trip_id,
      ownerId: trip.owner_id,
      ownerName: trip.owner_name,
      originCity: trip.origin_city,
      amount: trip.amount,
      approvedAt: trip.approved_at,
      paymentStatus: trip.payment_status,
    })),
  }
}

// --- GET /payments/accounting-export ---
export type ExportFormat = 'csv' | 'json'
export type ExportOptions = {
  // Datas da despesa (AAAA-MM-DD), inclusivas.
  startDate: string
  endDate: string
  format: ExportFormat
  // CSV: um caractere; padrão ";". Não pode ser letra, dígito, aspas, quebra de linha nem igual ao decimal.
  separator: string
  decimalSeparator: ',' | '.'
  // CSV: prefixa o BOM UTF-8 (o Excel pt-BR exige para acentos).
  bom: boolean
  paymentStatus?: PaymentStatus
}

export const defaultExportOptions: Omit<ExportOptions, 'startDate' | 'endDate'> = {
  format: 'csv',
  separator: ';',
  decimalSeparator: ',',
  bom: true,
}
