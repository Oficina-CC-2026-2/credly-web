import type {
  CategoryForecastSummary,
  ForecastRecord,
  ManagerDashboardResponse,
  MonthlySpendingItem,
  PendingApprovalTripItem,
} from './types'

// Respostas de exemplo de GET /analytics/dashboard e POST /analytics/forecasts/recalculate
// no formato do servidor (Decimal em texto, campos sem dado nulos ou `[]`), só para testes.
// Contrato: credly-server, app/presentation/http/analytics.py.

export const FOOD_ID = '11111111-1111-4111-8111-111111111111'
export const HOTEL_ID = '22222222-2222-4222-8222-222222222222'
const TIMEZONE = 'America/Sao_Paulo'

// Resposta sem nenhuma parte preenchida: ponto de partida das três respostas abaixo.
export const emptyDashboard: ManagerDashboardResponse = {
  period: null,
  currency: 'BRL',
  amount: null,
  expense_count: null,
  by_category: [],
  by_month: [],
  pending_approval: null,
  approval_time: null,
  tenant_id: 'tenant-1',
  total_spent: null,
  spending_by_category: [],
  spending_by_month: [],
  pending_approval_count: null,
  pending_approval_trips: [],
  average_approval_time_hours: null,
  approved_trips_count: null,
  forecasts: [],
  forecast_by_category: [],
}

const spendingByMonth: MonthlySpendingItem[] = [
  {
    month: '2026-10',
    total_amount: '100.00',
    expense_count: 1,
    by_category: [
      { category_id: FOOD_ID, category_name: 'Alimentação', total_amount: '100.00' },
      { category_id: HOTEL_ID, category_name: 'Hospedagem', total_amount: '0.00' },
    ],
  },
  {
    month: '2026-11',
    total_amount: '60.00',
    expense_count: 3,
    by_category: [
      { category_id: FOOD_ID, category_name: 'Alimentação', total_amount: '40.00' },
      { category_id: HOTEL_ID, category_name: 'Hospedagem', total_amount: '20.00' },
    ],
  },
]

const pendingTrips: PendingApprovalTripItem[] = [
  {
    trip_id: 'trip-new',
    user_id: 'user-bruno',
    user_name: 'Bruno Dias',
    origin_city: 'Natal',
    start_date: '2026-11-01',
    end_date: '2026-11-03',
    closed_at: '2026-11-04T10:00:00Z',
    total_amount: '20.00',
    expense_count: 1,
  },
  {
    trip_id: 'trip-old',
    user_id: 'user-ana',
    user_name: 'Ana Silva',
    origin_city: 'Recife',
    start_date: '2026-10-28',
    end_date: '2026-10-30',
    closed_at: '2026-10-31T10:00:00Z',
    total_amount: '30.00',
    expense_count: 2,
  },
]

const forecastByCategory: CategoryForecastSummary[] = [
  {
    category_id: FOOD_ID,
    category_name: 'Alimentação',
    historical_monthly_average: '23.33',
    next_month_predicted_amount: '100.00',
    method: 'weighted_moving_average',
    window_months: 6,
    predictions: [
      { month: '2026-12', forecast_month: '2026-12-01', predicted_amount: '100.00' },
      { month: '2027-01', forecast_month: '2027-01-01', predicted_amount: '90.00' },
    ],
  },
  {
    category_id: HOTEL_ID,
    category_name: 'Hospedagem',
    historical_monthly_average: '3.33',
    next_month_predicted_amount: '20.00',
    method: 'weighted_moving_average',
    window_months: 6,
    predictions: [
      { month: '2026-12', forecast_month: '2026-12-01', predicted_amount: '20.00' },
      { month: '2027-01', forecast_month: '2027-01-01', predicted_amount: '15.00' },
    ],
  },
]

const forecasts: ForecastRecord[] = forecastByCategory.flatMap((category) =>
  category.predictions.map((prediction) => ({
    id: `forecast-${category.category_id}-${prediction.month}`,
    category_id: category.category_id,
    category_name: category.category_name,
    forecast_month: prediction.forecast_month,
    month: prediction.month,
    predicted_amount: prediction.predicted_amount,
    method: category.method,
    window_months: category.window_months,
    calculated_at: '2026-11-05T03:00:00Z',
  })),
)

// Campos de histórico e previsão (S6-13): vêm na consulta por janela e no recálculo.
const predictive = {
  total_spent: '160.00',
  spending_by_category: [
    { category_id: FOOD_ID, category_name: 'Alimentação', total_amount: '140.00', percentage: 87.5, expense_count: 3 },
    { category_id: HOTEL_ID, category_name: 'Hospedagem', total_amount: '20.00', percentage: 12.5, expense_count: 1 },
  ],
  spending_by_month: spendingByMonth,
  pending_approval_count: 2,
  pending_approval_trips: pendingTrips,
  average_approval_time_hours: 11.7,
  approved_trips_count: 3,
  forecasts,
  forecast_by_category: forecastByCategory,
}

// GET /analytics/dashboard?months=6&horizon_months=3: o servidor preenche também os campos
// de indicadores, sem o tempo de espera da fila (`waiting_seconds` nulo) e sem a série mensal
// do tempo de aprovação.
export const windowDashboard: ManagerDashboardResponse = {
  ...emptyDashboard,
  ...predictive,
  period: { start: '2026-10', end: '2026-11', timezone: TIMEZONE },
  amount: '160.00',
  expense_count: 4,
  by_category: [
    { category_id: FOOD_ID, category_name: 'Alimentação', amount: '140.00', expense_count: 3 },
    { category_id: HOTEL_ID, category_name: 'Hospedagem', amount: '20.00', expense_count: 1 },
  ],
  by_month: [
    { month: '2026-10', amount: '100.00', expense_count: 1 },
    { month: '2026-11', amount: '60.00', expense_count: 3 },
  ],
  pending_approval: {
    count: 2,
    amount: '50.00',
    oldest: pendingTrips.map((trip) => ({
      trip_id: trip.trip_id,
      user_id: trip.user_id,
      user_name: trip.user_name,
      origin_city: trip.origin_city,
      start_date: trip.start_date,
      end_date: trip.end_date,
      submitted_at: trip.closed_at,
      waiting_seconds: null,
      amount: trip.total_amount,
    })),
  },
  approval_time: { average_seconds: 42120, decided_trips: 3, by_month: [] },
}

// GET /analytics/dashboard?from=2026-06&to=2026-11: só os indicadores do período, com a fila
// limitada a 5 viagens, sem `start_date`, e a série mensal do tempo de aprovação.
export const periodDashboard: ManagerDashboardResponse = {
  ...emptyDashboard,
  period: { start: '2026-06', end: '2026-11', timezone: TIMEZONE },
  amount: '160.00',
  expense_count: 4,
  by_category: windowDashboard.by_category,
  by_month: [
    { month: '2026-09', amount: '10.00', expense_count: 1 },
    { month: '2026-10', amount: '100.00', expense_count: 1 },
    { month: '2026-11', amount: '50.00', expense_count: 2 },
  ],
  pending_approval: {
    count: 3,
    amount: '50.00',
    oldest: [
      { trip_id: 'trip-legacy', user_id: null, user_name: 'Carla Souza', origin_city: 'Salvador', start_date: null, end_date: null, submitted_at: null, waiting_seconds: null, amount: '0.00' },
      { trip_id: 'trip-old', user_id: 'user-ana', user_name: 'Ana Silva', origin_city: 'Recife', start_date: null, end_date: '2026-10-30', submitted_at: '2026-11-01T10:00:00Z', waiting_seconds: 3 * 86400, amount: '30.00' },
      { trip_id: 'trip-new', user_id: 'user-bruno', user_name: 'Bruno Dias', origin_city: 'Natal', start_date: null, end_date: '2026-11-03', submitted_at: '2026-11-05T10:00:00Z', waiting_seconds: 86400, amount: '20.00' },
    ],
  },
  approval_time: {
    average_seconds: 42000,
    decided_trips: 3,
    by_month: [
      { month: '2026-06', average_seconds: null, decided_trips: 0 },
      { month: '2026-10', average_seconds: 54000, decided_trips: 2 },
      { month: '2026-11', average_seconds: 18000, decided_trips: 1 },
    ],
  },
}

// POST /analytics/forecasts/recalculate: mesmo formato da consulta por janela, com a previsão nova.
export const recalculatedDashboard: ManagerDashboardResponse = {
  ...windowDashboard,
  forecast_by_category: forecastByCategory.map((category) => ({
    ...category,
    next_month_predicted_amount: category.category_id === FOOD_ID ? '110.00' : '25.00',
  })),
}
