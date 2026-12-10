import { parseInstant } from '../../lib/datetime'
import { sumMoney } from './money'
import type {
  CategoryForecastSummary,
  DashboardMonthApprovalTime,
  ManagerDashboardResponse,
} from './types'

// A resposta do servidor é um superset: cada consulta (janela móvel, período fechado ou
// recálculo) preenche só uma parte dos campos e deixa a outra nula ou vazia. Este módulo
// é o único lugar que reconcilia as duas metades, para as telas lerem um modelo só.

export type SpendingRow = {
  id: string
  label: string
  amount: string
  expenseCount: number | null
  // Participação no total, em % (duas casas).
  share: number
}

export type MonthRow = { month: string; amount: string; expenseCount: number }

export type PendingTripRow = {
  id: string
  userName: string
  originCity: string
  startDate: string | null
  endDate: string | null
  expenseCount: number | null
  amount: string
  // Tempo na fila; nulo quando a viagem não tem data de envio registrada.
  waitingSeconds: number | null
}

export type DashboardView = {
  period: { start: string; end: string } | null
  amount: string
  expenseCount: number | null
  categories: SpendingRow[]
  months: MonthRow[]
  pendingCount: number
  pendingAmount: string | null
  pendingTrips: PendingTripRow[]
  averageApprovalSeconds: number | null
  decidedTrips: number
  approvalByMonth: DashboardMonthApprovalTime[]
  forecastByCategory: CategoryForecastSummary[]
  nextMonthForecast: string | null
}

export type ChartPoint = { month: string; amount: number; kind: 'historical' | 'forecast' }

export const ALL_CATEGORIES = 'ALL'

function shareOf(amount: string, total: number) {
  return total > 0 ? Math.round((Number(amount) * 10000) / total) / 100 : 0
}

function categoryRows(data: ManagerDashboardResponse): SpendingRow[] {
  if (data.spending_by_category.length) {
    return data.spending_by_category.map((item) => ({
      id: item.category_id,
      label: item.category_name,
      amount: item.total_amount,
      expenseCount: item.expense_count,
      share: item.percentage,
    }))
  }
  const total = data.by_category.reduce((sum, item) => sum + Number(item.amount), 0)
  return data.by_category.map((item) => ({
    id: item.category_id,
    label: item.category_name,
    amount: item.amount,
    expenseCount: item.expense_count,
    share: shareOf(item.amount, total),
  }))
}

function monthRows(data: ManagerDashboardResponse): MonthRow[] {
  if (data.by_month.length) {
    return data.by_month.map((item) => ({ month: item.month, amount: item.amount, expenseCount: item.expense_count }))
  }
  return data.spending_by_month.map((item) => ({
    month: item.month,
    amount: item.total_amount,
    expenseCount: item.expense_count,
  }))
}

function waitingSince(isoInstant: string | null, now: number): number | null {
  if (!isoInstant) return null
  const sent = parseInstant(isoInstant)
  return sent ? Math.max(0, Math.floor((now - sent.getTime()) / 1000)) : null
}

// Mais antigas primeiro; viagem sem data de envio vai na frente (mesma ordem do servidor).
function byLongestWait(a: PendingTripRow, b: PendingTripRow) {
  const rank = (row: PendingTripRow) => row.waitingSeconds ?? Number.POSITIVE_INFINITY
  return rank(a) === rank(b) ? 0 : rank(b) > rank(a) ? 1 : -1
}

function pendingRows(data: ManagerDashboardResponse, now: number): PendingTripRow[] {
  const detail = new Map(data.pending_approval_trips.map((trip) => [trip.trip_id, trip]))
  const oldest = data.pending_approval?.oldest ?? []
  const rows: PendingTripRow[] = oldest.length
    ? oldest.map((trip) => ({
        id: trip.trip_id,
        userName: trip.user_name,
        originCity: trip.origin_city,
        startDate: trip.start_date,
        endDate: trip.end_date,
        expenseCount: detail.get(trip.trip_id)?.expense_count ?? null,
        amount: trip.amount,
        waitingSeconds: trip.waiting_seconds ?? waitingSince(trip.submitted_at, now),
      }))
    : data.pending_approval_trips.map((trip) => ({
        id: trip.trip_id,
        userName: trip.user_name,
        originCity: trip.origin_city,
        startDate: trip.start_date,
        endDate: trip.end_date,
        expenseCount: trip.expense_count,
        amount: trip.total_amount,
        waitingSeconds: waitingSince(trip.closed_at, now),
      }))
  return rows.sort(byLongestWait)
}

export function toDashboardView(data: ManagerDashboardResponse, now = Date.now()): DashboardView {
  const categories = categoryRows(data)
  const pendingTrips = pendingRows(data, now)
  const averageSeconds = data.approval_time
    ? data.approval_time.average_seconds
    : data.average_approval_time_hours == null
      ? null
      : Math.round(data.average_approval_time_hours * 3600)

  return {
    period: data.period ? { start: data.period.start, end: data.period.end } : null,
    amount: data.amount ?? data.total_spent ?? '0.00',
    expenseCount: data.expense_count ?? (categories.length
      ? categories.reduce((sum, item) => sum + (item.expenseCount ?? 0), 0)
      : null),
    categories,
    months: monthRows(data),
    pendingCount: data.pending_approval?.count ?? data.pending_approval_count ?? pendingTrips.length,
    pendingAmount: data.pending_approval?.amount
      ?? (pendingTrips.length ? sumMoney(pendingTrips.map((trip) => trip.amount)) : null),
    pendingTrips,
    averageApprovalSeconds: averageSeconds,
    decidedTrips: data.approval_time?.decided_trips ?? data.approved_trips_count ?? 0,
    approvalByMonth: data.approval_time?.by_month ?? [],
    forecastByCategory: data.forecast_by_category,
    nextMonthForecast: data.forecast_by_category.length
      ? sumMoney(data.forecast_by_category.map((item) => item.next_month_predicted_amount))
      : null,
  }
}

// Barras do gráfico: gasto mensal observado e, depois, a previsão somada das categorias.
// `categoryId` limita as duas séries a uma categoria.
export function buildChartSeries(data: ManagerDashboardResponse, categoryId = ALL_CATEGORIES): ChartPoint[] {
  const all = categoryId === ALL_CATEGORIES
  const historical: ChartPoint[] = data.spending_by_month.length
    ? data.spending_by_month.map((item) => ({
        month: item.month,
        amount: Number(all
          ? item.total_amount
          : item.by_category.find((category) => category.category_id === categoryId)?.total_amount ?? 0),
        kind: 'historical',
      }))
    : all
      ? data.by_month.map((item) => ({ month: item.month, amount: Number(item.amount), kind: 'historical' }))
      : []

  const forecastAmounts = new Map<string, string[]>()
  for (const category of data.forecast_by_category) {
    if (!all && category.category_id !== categoryId) continue
    for (const prediction of category.predictions) {
      forecastAmounts.set(prediction.month, [...(forecastAmounts.get(prediction.month) ?? []), prediction.predicted_amount])
    }
  }
  // Os valores são somados como decimais; só o ponto de cada barra vira número, para desenhar.
  const forecast: ChartPoint[] = [...forecastAmounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, amounts]) => ({ month, amount: Number(sumMoney(amounts)), kind: 'forecast' }))

  return [...historical, ...forecast]
}
