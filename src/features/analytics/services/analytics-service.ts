import { ApiClient } from '../../auth/services/api-client'
import { tokenStore } from '../../auth/services/token-store'
import type {
  CategoryForecastSummary,
  ManagerDashboardData,
  MonthlySpendingItem,
  PendingApprovalTripItem,
} from '../types'

export const DEMO_TENANT_A_ID = 'bc715849-43e7-4ffd-9a02-f1d886be6567'
export const DEMO_TENANT_B_ID = '74377a81-dd68-4f36-b2ef-09bbe9db260a'

const DEMO_MONTHS = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']
const FORECAST_MONTHS = ['2026-11', '2026-12', '2027-01']

type CategoryHistorySpec = {
  id: string
  name: string
  monthly: number[]
}

const TENANT_A_CATEGORIES: CategoryHistorySpec[] = [
  { id: 'cat-a-hosp', name: 'Hospedagem', monthly: [1200, 1350, 1420, 1500, 1650, 1800] },
  { id: 'cat-a-alim', name: 'Alimentação', monthly: [480, 520, 560, 610, 640, 700] },
  { id: 'cat-a-tran', name: 'Transporte', monthly: [320, 350, 390, 410, 450, 490] },
  { id: 'cat-a-comb', name: 'Combustível', monthly: [210, 240, 260, 280, 310, 340] },
  { id: 'cat-a-outr', name: 'Outros', monthly: [0, 0, 0, 0, 0, 0] },
]

const TENANT_B_CATEGORIES: CategoryHistorySpec[] = [
  { id: 'cat-b-hosp', name: 'Hospedagem', monthly: [900, 950, 1020, 1100, 1180, 1260] },
  { id: 'cat-b-alim', name: 'Alimentação', monthly: [360, 390, 410, 440, 470, 510] },
  { id: 'cat-b-tran', name: 'Transporte', monthly: [250, 270, 290, 310, 340, 370] },
  { id: 'cat-b-outr', name: 'Outros', monthly: [120, 140, 150, 165, 180, 200] },
  { id: 'cat-b-comb', name: 'Combustível', monthly: [0, 0, 0, 0, 0, 0] },
]

export function calculateWeightedMovingAverage(values: number[]): number {
  if (values.length === 0) return 0
  let weightSum = 0
  let weightedTotal = 0
  values.forEach((value, idx) => {
    const weight = idx + 1
    weightSum += weight
    weightedTotal += value * weight
  })
  return weightSum > 0 ? Math.round((weightedTotal / weightSum) * 100) / 100 : 0
}

export function forecastWeightedMovingAverageSeries(
  values: number[],
  windowMonths = 6,
  horizonMonths = 3,
): number[] {
  const rolling = values.slice(-windowMonths)
  while (rolling.length < windowMonths) {
    rolling.unshift(0)
  }
  const predictions: number[] = []
  for (let step = 0; step < horizonMonths; step += 1) {
    const window = rolling.slice(-windowMonths)
    const nextVal = calculateWeightedMovingAverage(window)
    predictions.push(nextVal)
    rolling.push(nextVal)
  }
  return predictions
}

export function buildDemoManagerDashboard(tenantId?: string | null): ManagerDashboardData {
  const isTenantB = tenantId === DEMO_TENANT_B_ID
  const resolvedTenantId = isTenantB ? DEMO_TENANT_B_ID : (tenantId || DEMO_TENANT_A_ID)
  const specs = isTenantB ? TENANT_B_CATEGORIES : TENANT_A_CATEGORIES

  const categoryTotals = specs.map((spec) => {
    const total = spec.monthly.reduce((acc, v) => acc + v, 0)
    const count = spec.monthly.filter((v) => v > 0).length
    return { ...spec, total, count }
  })
  const grandTotal = categoryTotals.reduce((acc, item) => acc + item.total, 0)

  const spendingByCategory = [...categoryTotals]
    .sort((a, b) => b.total - a.total)
    .map((item) => ({
      category_id: item.id,
      category_name: item.name,
      total_amount: item.total.toFixed(2),
      percentage: grandTotal > 0 ? Math.round((item.total * 10000) / grandTotal) / 100 : 0,
      expense_count: item.count,
    }))

  const spendingByMonth: MonthlySpendingItem[] = DEMO_MONTHS.map((month, monthIdx) => {
    const byCategory = specs.map((spec) => ({
      category_id: spec.id,
      category_name: spec.name,
      total_amount: (spec.monthly[monthIdx] ?? 0).toFixed(2),
    }))
    const monthTotal = specs.reduce((acc, spec) => acc + (spec.monthly[monthIdx] ?? 0), 0)
    return {
      month,
      total_amount: monthTotal.toFixed(2),
      by_category: byCategory,
    }
  })

  const forecastByCategory: CategoryForecastSummary[] = specs
    .map((spec) => {
      const series = forecastWeightedMovingAverageSeries(spec.monthly, 6, 3)
      const avg = Math.round((spec.monthly.reduce((acc, v) => acc + v, 0) / 6) * 100) / 100
      return {
        category_id: spec.id,
        category_name: spec.name,
        historical_monthly_average: avg.toFixed(2),
        next_month_predicted_amount: (series[0] ?? 0).toFixed(2),
        method: 'weighted_moving_average',
        window_months: 6,
        predictions: FORECAST_MONTHS.map((m, idx) => ({
          month: m,
          forecast_month: `${m}-01`,
          predicted_amount: (series[idx] ?? 0).toFixed(2),
        })),
      }
    })
    .sort(
      (a, b) =>
        Number(b.next_month_predicted_amount) - Number(a.next_month_predicted_amount),
    )

  const pendingTrips: PendingApprovalTripItem[] = isTenantB
    ? [
        {
          trip_id: 'pending-b-01',
          user_id: '00000000-0000-0000-0000-000000000203',
          user_name: 'Colaborador B',
          origin_city: 'Manaus',
          start_date: '2026-10-23',
          end_date: '2026-10-26',
          closed_at: '2026-10-26T17:30:00Z',
          total_amount: '1580.00',
          expense_count: 3,
        },
      ]
    : [
        {
          trip_id: 'pending-a-01',
          user_id: '00000000-0000-0000-0000-000000000103',
          user_name: 'Colaborador A',
          origin_city: 'Joinville',
          start_date: '2026-10-22',
          end_date: '2026-10-24',
          closed_at: '2026-10-24T17:30:00Z',
          total_amount: '1385.00',
          expense_count: 3,
        },
        {
          trip_id: 'pending-a-02',
          user_id: '00000000-0000-0000-0000-000000000103',
          user_name: 'Colaborador A',
          origin_city: 'Ribeirão Preto',
          start_date: '2026-10-26',
          end_date: '2026-10-28',
          closed_at: '2026-10-28T17:30:00Z',
          total_amount: '1075.00',
          expense_count: 3,
        },
      ]

  return {
    tenant_id: resolvedTenantId,
    total_spent: grandTotal.toFixed(2),
    spending_by_category: spendingByCategory,
    spending_by_month: spendingByMonth,
    pending_approval_count: pendingTrips.length,
    pending_approval_trips: pendingTrips,
    average_approval_time_hours: isTenantB ? 12.0 : 7.0,
    approved_trips_count: 6,
    forecast_by_category: forecastByCategory,
    usingDemoFallback: true,
  }
}

export interface AnalyticsService {
  getDashboard(tenantId?: string | null): Promise<ManagerDashboardData>
  recalculateForecasts(tenantId?: string | null): Promise<ManagerDashboardData>
}

type AnalyticsApi = Pick<ApiClient, 'request'>

export class HttpAnalyticsService implements AnalyticsService {
  constructor(private readonly api: AnalyticsApi = new ApiClient()) {}

  private isDemoSession(): boolean {
    return (
      tokenStore.getAccessToken() === 'demo-access-token' ||
      Boolean(tokenStore.getDemoUser())
    )
  }

  async getDashboard(tenantId?: string | null): Promise<ManagerDashboardData> {
    if (this.isDemoSession()) {
      return buildDemoManagerDashboard(tenantId)
    }
    try {
      const response = await this.api.request<ManagerDashboardData>(
        '/analytics/dashboard?months=6&horizon_months=3',
        { authenticated: true, retryAfterRefresh: false },
      )
      return { ...response, usingDemoFallback: false }
    } catch {
      return buildDemoManagerDashboard(tenantId)
    }
  }

  async recalculateForecasts(tenantId?: string | null): Promise<ManagerDashboardData> {
    if (this.isDemoSession()) {
      return buildDemoManagerDashboard(tenantId)
    }
    try {
      const response = await this.api.request<ManagerDashboardData>(
        '/analytics/forecasts/recalculate',
        {
          method: 'POST',
          authenticated: true,
          retryAfterRefresh: false,
          body: JSON.stringify({ window_months: 6, horizon_months: 3 }),
        },
      )
      return { ...response, usingDemoFallback: false }
    } catch {
      return buildDemoManagerDashboard(tenantId)
    }
  }
}

export const analyticsService: AnalyticsService = new HttpAnalyticsService()
