// Contratos de credly-server usados pelo painel de aprovação (S5-09):
// GET /trips e GET /trips/{id} (S4-02), GET /users (S3-04) e
// POST /trips/{id}/approve|reject (S5-08).

export type TripStatus = 'aberta' | 'encerrada' | 'aguardando_aprovacao' | 'aprovada' | 'rejeitada'
export type PolicyStatus = 'conforme' | 'alerta' | 'violacao'

export type TripDecisionMaker = { id: string; name: string }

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
  policy_status: PolicyStatus | null
  policy_reasons: string[]
}
export type CategoryTotalDto = { category_id: string; category_name: string; total: string }
export type TripDetailDto = TripDto & {
  expenses: ExpenseDto[]
  totals_by_category: CategoryTotalDto[]
  total: string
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
}
export type OcrResultDto = {
  amount: string
  category_id: string
  expense_date: string
  status: string
  ocr_status: string | null
  extraction: { amount: string | null; category_id: string | null; expense_date: string | null; confidence: string | number | null } | null
}
// Indicadores agregados de GET /analytics/dashboard (S6-06, query from/to em AAAA-MM).
export type ManagerDashboardData = {
  period: { start: string; end: string; timezone: string }
  currency: 'BRL'
  amount: string
  expense_count: number
  by_category: { category_id: string; category_name: string; amount: string; expense_count: number }[]
  by_month: { month: string; amount: string; expense_count: number }[]
  pending_approval: {
    count: number
    amount: string
    oldest: { trip_id: string; user_name: string; origin_city: string; end_date: string | null; submitted_at: string | null; waiting_seconds: number | null; amount: string }[]
  }
  approval_time: { average_seconds: number | null; decided_trips: number; by_month: { month: string; average_seconds: number | null; decided_trips: number }[] }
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
  policyStatus: PolicyStatus | null
  policyReasons: string[]
}
export type TripDetail = { trip: Trip; expenses: TripExpense[]; total: string }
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

export function tripDetailFromDto(dto: TripDetailDto): TripDetail {
  const categories = new Map(dto.totals_by_category.map((item) => [item.category_id, item.category_name]))
  return {
    trip: tripFromDto(dto),
    expenses: dto.expenses.map((expense) => ({
      id: expense.id,
      date: expense.expense_date,
      categoryName: categories.get(expense.category_id) ?? 'Sem categoria',
      amount: expense.amount,
      policyStatus: expense.policy_status,
      policyReasons: expense.policy_reasons,
    })),
    total: dto.total,
  }
}

export function teamMemberFromDto(dto: TeamMemberDto): TeamMember {
  return { id: dto.id, name: dto.name }
}
