// Contrato de credly-server para GET /analytics/dashboard (consulta `months` e
// `horizon_months`, ou `from` e `to`) e POST /analytics/forecasts/recalculate
// (app/presentation/http/analytics.py). As duas consultas e o recálculo devolvem o
// mesmo esquema, `ManagerDashboardResponse`; cada resposta preenche só uma parte.
//
// Decimal chega como texto ("160.00"), UUID e datas como texto ISO. Campos `| null`
// são nulos na resposta; listas nunca vêm nulas (o servidor devolve `[]`).

// --- Indicadores do período (S6-06) ---
export type DashboardPeriod = { start: string; end: string; timezone: string }

export type DashboardCategoryTotal = {
  category_id: string
  category_name: string
  amount: string
  expense_count: number
}

export type DashboardMonthTotal = { month: string; amount: string; expense_count: number }

export type DashboardPendingTrip = {
  trip_id: string
  user_id: string | null
  user_name: string
  origin_city: string
  start_date: string | null
  end_date: string | null
  submitted_at: string | null
  waiting_seconds: number | null
  amount: string
}

export type DashboardPending = { count: number; amount: string; oldest: DashboardPendingTrip[] }

export type DashboardMonthApprovalTime = {
  month: string
  average_seconds: number | null
  decided_trips: number
}

export type DashboardApprovalTime = {
  average_seconds: number | null
  decided_trips: number
  by_month: DashboardMonthApprovalTime[]
}

// --- Histórico e previsão por média móvel ponderada (S6-13) ---
export type CategorySpendingItem = {
  category_id: string
  category_name: string
  total_amount: string
  percentage: number
  expense_count: number
}

export type MonthlyCategoryAmountItem = {
  category_id: string
  category_name: string
  total_amount: string
}

export type MonthlySpendingItem = {
  month: string
  total_amount: string
  by_category: MonthlyCategoryAmountItem[]
  expense_count: number
}

export type PendingApprovalTripItem = {
  trip_id: string
  user_id: string
  user_name: string
  origin_city: string
  start_date: string
  end_date: string | null
  closed_at: string | null
  total_amount: string
  expense_count: number
}

export type ForecastRecord = {
  id: string
  category_id: string
  category_name: string
  forecast_month: string
  month: string
  predicted_amount: string
  method: string
  window_months: number
  calculated_at: string
}

export type CategoryPredictionPoint = {
  month: string
  forecast_month: string
  predicted_amount: string
}

export type CategoryForecastSummary = {
  category_id: string
  category_name: string
  historical_monthly_average: string
  next_month_predicted_amount: string
  method: string
  window_months: number
  predictions: CategoryPredictionPoint[]
}

export type ManagerDashboardResponse = {
  // S6-06
  period: DashboardPeriod | null
  currency: string
  amount: string | null
  expense_count: number | null
  by_category: DashboardCategoryTotal[]
  by_month: DashboardMonthTotal[]
  pending_approval: DashboardPending | null
  approval_time: DashboardApprovalTime | null
  // S6-06 e S6-13
  tenant_id: string | null
  total_spent: string | null
  spending_by_category: CategorySpendingItem[]
  spending_by_month: MonthlySpendingItem[]
  pending_approval_count: number | null
  pending_approval_trips: PendingApprovalTripItem[]
  average_approval_time_hours: number | null
  approved_trips_count: number | null
  forecasts: ForecastRecord[]
  forecast_by_category: CategoryForecastSummary[]
}

// Corpo de POST /analytics/forecasts/recalculate (janela 1-24 e horizonte 1-12 meses).
export type RecalculateForecastsRequest = {
  window_months: number
  horizon_months: number
  reference_month?: string | null
}

// Consulta por período fechado, em AAAA-MM. Sem `from` e `to`, o servidor usa a janela
// móvel (`months` e `horizon_months`) e devolve também a previsão.
export type DashboardQuery = { from?: string; to?: string }

// O que o serviço entrega às telas: a resposta do servidor mais a marca do modo demonstração.
export type ManagerDashboardData = ManagerDashboardResponse & { usingDemoFallback?: boolean }
