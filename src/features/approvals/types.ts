// Contratos de credly-server usados pelo painel de aprovação (S5-09):
// GET /trips e GET /trips/{id} (S4-02), GET /users (S3-04) e
// POST /trips/{id}/approve|reject (S5-08). Os sinais de risco (`antifraud`) vêm de GET /trips/{id}
// e de GET /approvals/trips, só para admin e financeiro (o colaborador recebe null).

export type TripStatus = 'aberta' | 'encerrada' | 'aguardando_aprovacao' | 'aprovada' | 'rejeitada'
export type PolicyStatus = 'conforme' | 'alerta' | 'violacao'

export type TripDecisionMaker = { id: string; name: string }

// Bloco antifraud de uma despesa (ExpenseAntifraudResponse).
export type RiskAlertDto = { code: string; message: string; details?: Record<string, unknown> | null }
export type ExpenseValuesDto = { amount: string; category_id: string | null; category_name?: string | null; expense_date: string }
export type ExpenseCorrectionDto = {
  corrected_by: { id: string; name: string }
  corrected_at: string
  before: ExpenseValuesDto
  after: ExpenseValuesDto
}
export type ExpenseOcrEvidenceDto = {
  source?: 'ocr' | 'sefaz' | null
  amount?: string | null
  category_id?: string | null
  category_name?: string | null
  expense_date?: string | null
  issuer_cnpj?: string | null
  // Decimal como texto: "0.6100".
  confidence?: string | null
  nfce_access_key?: string | null
}
export type ExpenseAntifraudDto = {
  requires_approver_review: boolean
  risk_alerts: RiskAlertDto[]
  ocr: ExpenseOcrEvidenceDto | null
  corrections: ExpenseCorrectionDto[]
}
// Resumo da viagem (TripAntifraudSummary).
export type TripAntifraudSummaryDto = {
  requires_approver_review: boolean
  expenses_to_review: number
  corrected_expenses: number
  risk_alert_count: number
}

export type TripDto = {
  id: string
  tenant_id: string
  user_id: string
  origin_city: string
  start_date: string
  end_date: string | null
  status: TripStatus
  // Dados da decisão (TripResponse do backend): ausentes em respostas antigas.
  rejection_reason?: string | null
  submitted_at?: string | null
  decided_at?: string | null
  decided_by?: TripDecisionMaker | null
}
export type TripListDto = { items: TripDto[]; page: number; page_size: number; total: number }
export type ExpenseDto = {
  id: string
  category_id: string
  amount: string
  expense_date: string
  status?: string
  policy_status: PolicyStatus | null
  policy_reasons: string[]
  ocr_status?: string | null
  has_receipt?: boolean
  receipt?: { object_key: string; ocr_status?: string | null } | null
  // null para o colaborador; ausente em respostas de servidores antigos.
  antifraud?: ExpenseAntifraudDto | null
}
export type CategoryTotalDto = { category_id: string; category_name: string; total: string }
export type TripDetailDto = TripDto & {
  expenses: ExpenseDto[]
  totals_by_category: CategoryTotalDto[]
  total: string
  antifraud?: TripAntifraudSummaryDto | null
}
export type TeamMemberDto = { id: string; name: string }

// Tela de revisão da viagem (ApprovalDetail): usa os campos crus do backend que o
// quadro não precisa, como a chave do comprovante e o status da leitura (OCR).
export type ReviewExpenseDto = ExpenseDto & {
  status: string
  ocr_status: string | null
  receipt: { object_key: string } | null
}
export type TripReviewDto = TripDto & {
  total: string
  expenses: ReviewExpenseDto[]
  totals_by_category: (CategoryTotalDto & { expense_count: number })[]
  antifraud?: TripAntifraudSummaryDto | null
}
export type OcrResultDto = {
  amount: string
  category_id: string
  expense_date: string
  status: string
  ocr_status: string | null
  extraction: { amount: string | null; category_id: string | null; expense_date: string | null; confidence: string | number | null } | null
}
export type ExpenseDecisionResultDto = { status: string }

export type Trip = {
  id: string
  tenantId: string
  userId: string
  originCity: string
  startDate: string
  endDate: string | null
  status: TripStatus
  rejectionReason?: string | null
  submittedAt?: string | null
  decidedAt?: string | null
  decidedBy?: TripDecisionMaker | null
}
export type TripExpense = {
  id: string
  date: string
  categoryName: string
  amount: string
  status?: string
  policyStatus: PolicyStatus | null
  policyReasons: string[]
  ocrStatus?: string | null
  hasReceipt?: boolean
  objectKey?: string | null
  // Sinais de risco para o aprovador; null/ausente quando a API não os envia.
  risk?: ExpenseRisk | null
}
export type TripDetail = { trip: Trip; expenses: TripExpense[]; total: string; risk?: TripRisk | null }

// Sinais de risco no formato do painel (camelCase).
export type RiskAlert = { code: string; message: string; details: Record<string, unknown> }
export type ExpenseValues = { amount: string; categoryName: string | null; date: string }
export type ExpenseCorrection = { correctedBy: { id: string; name: string }; correctedAt: string; before: ExpenseValues; after: ExpenseValues }
export type OcrEvidence = {
  source: 'ocr' | 'sefaz' | null
  amount: string | null
  categoryName: string | null
  date: string | null
  issuerCnpj: string | null
  // Fração de 0 a 1; null quando a API não informa.
  confidence: number | null
  nfceAccessKey: string | null
}
export type ExpenseRisk = {
  requiresReview: boolean
  alerts: RiskAlert[]
  ocr: OcrEvidence | null
  corrections: ExpenseCorrection[]
}
export type TripRisk = { requiresReview: boolean; expensesToReview: number; correctedExpenses: number; alertCount: number }
export type TeamMember = { id: string; name: string }

export function tripFromDto(dto: TripDto): Trip {
  return {
    id: dto.id,
    tenantId: dto.tenant_id,
    userId: dto.user_id,
    originCity: dto.origin_city,
    startDate: dto.start_date,
    endDate: dto.end_date,
    status: dto.status,
    ...(dto.rejection_reason !== undefined ? { rejectionReason: dto.rejection_reason } : {}),
    ...(dto.submitted_at !== undefined ? { submittedAt: dto.submitted_at } : {}),
    ...(dto.decided_at !== undefined ? { decidedAt: dto.decided_at } : {}),
    ...(dto.decided_by !== undefined ? { decidedBy: dto.decided_by } : {}),
  }
}

const confidenceOf = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export function expenseRiskFromDto(dto: ExpenseAntifraudDto | null | undefined): ExpenseRisk | null {
  if (!dto) return null
  const values = (item: ExpenseValuesDto): ExpenseValues => ({
    amount: item.amount,
    categoryName: item.category_name ?? null,
    date: item.expense_date,
  })
  return {
    requiresReview: dto.requires_approver_review,
    alerts: (dto.risk_alerts ?? []).map((alert) => ({ code: alert.code, message: alert.message, details: alert.details ?? {} })),
    ocr: dto.ocr ? {
      source: dto.ocr.source ?? null,
      amount: dto.ocr.amount ?? null,
      categoryName: dto.ocr.category_name ?? null,
      date: dto.ocr.expense_date ?? null,
      issuerCnpj: dto.ocr.issuer_cnpj ?? null,
      confidence: confidenceOf(dto.ocr.confidence),
      nfceAccessKey: dto.ocr.nfce_access_key ?? null,
    } : null,
    corrections: (dto.corrections ?? []).map((item) => ({
      correctedBy: item.corrected_by,
      correctedAt: item.corrected_at,
      before: values(item.before),
      after: values(item.after),
    })),
  }
}

export function tripRiskFromDto(dto: TripAntifraudSummaryDto | null | undefined): TripRisk | null {
  if (!dto) return null
  return {
    requiresReview: dto.requires_approver_review,
    expensesToReview: dto.expenses_to_review,
    correctedExpenses: dto.corrected_expenses,
    alertCount: dto.risk_alert_count,
  }
}

export function tripDetailFromDto(dto: TripDetailDto): TripDetail {
  const categories = new Map(dto.totals_by_category.map((item) => [item.category_id, item.category_name]))
  return {
    trip: tripFromDto(dto),
    expenses: dto.expenses.map((expense) => ({
      id: expense.id,
      date: expense.expense_date,
      categoryName: categories.get(expense.category_id) ?? 'Sem categoria',
      amount: expense.amount,
      status: expense.status,
      policyStatus: expense.policy_status,
      policyReasons: expense.policy_reasons,
      ocrStatus: expense.ocr_status ?? expense.receipt?.ocr_status ?? null,
      hasReceipt: expense.has_receipt ?? Boolean(expense.receipt),
      objectKey: expense.receipt?.object_key ?? null,
      risk: expenseRiskFromDto(expense.antifraud),
    })),
    total: dto.total,
    risk: tripRiskFromDto(dto.antifraud),
  }
}

export function teamMemberFromDto(dto: TeamMemberDto): TeamMember {
  return { id: dto.id, name: dto.name }
}
