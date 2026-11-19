// Contratos de credly-server usados pelo painel de aprovação (S5-09):
// GET /trips e GET /trips/{id} (S4-02), GET /users (S3-04) e
// POST /trips/{id}/approve|reject (S5-08).

export type TripStatus = 'aberta' | 'encerrada' | 'aguardando_aprovacao' | 'aprovada' | 'rejeitada'
export type PolicyStatus = 'conforme' | 'alerta' | 'violacao'

export type TripDto = {
  id: string
  tenant_id: string
  user_id: string
  origin_city: string
  start_date: string
  end_date: string | null
  status: TripStatus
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
}
export type CategoryTotalDto = { category_id: string; category_name: string; total: string }
export type TripDetailDto = TripDto & {
  expenses: ExpenseDto[]
  totals_by_category: CategoryTotalDto[]
  total: string
}
export type TeamMemberDto = { id: string; name: string }

export type Trip = {
  id: string
  tenantId: string
  userId: string
  originCity: string
  startDate: string
  endDate: string | null
  status: TripStatus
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
    })),
    total: dto.total,
  }
}

export function teamMemberFromDto(dto: TeamMemberDto): TeamMember {
  return { id: dto.id, name: dto.name }
}
