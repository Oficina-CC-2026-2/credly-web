export type CategorySpendingItem = {
  category_id: string
  category_name: string
  total_amount: string | number
  percentage: number
  expense_count: number
}

export type MonthlyCategoryAmountItem = {
  category_id: string
  category_name: string
  total_amount: string | number
}

export type MonthlySpendingItem = {
  month: string
  total_amount: string | number
  by_category: MonthlyCategoryAmountItem[]
}

export type PendingApprovalTripItem = {
  trip_id: string
  user_id: string
  user_name: string
  origin_city: string
  start_date: string
  end_date: string | null
  closed_at: string | null
  total_amount: string | number
  expense_count: number
}

export type CategoryPredictionPoint = {
  month: string
  forecast_month: string
  predicted_amount: string | number
}

export type CategoryForecastSummary = {
  category_id: string
  category_name: string
  historical_monthly_average: string | number
  next_month_predicted_amount: string | number
  method: string
  window_months: number
  predictions: CategoryPredictionPoint[]
}

export type ManagerDashboardData = {
  tenant_id: string
  total_spent: string | number
  spending_by_category: CategorySpendingItem[]
  spending_by_month: MonthlySpendingItem[]
  pending_approval_count: number
  pending_approval_trips: PendingApprovalTripItem[]
  average_approval_time_hours: number
  approved_trips_count: number
  forecast_by_category: CategoryForecastSummary[]
  usingDemoFallback?: boolean
}
