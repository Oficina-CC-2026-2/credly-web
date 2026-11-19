import { describe, expect, it } from 'vitest'
import { buildChartSeries, toDashboardView } from './dashboard-view'
import {
  FOOD_ID,
  HOTEL_ID,
  periodDashboard,
  recalculatedDashboard,
  windowDashboard,
} from './dashboard-fixtures'

const NOW = Date.parse('2026-11-05T10:00:00Z')

describe('modelo de tela do dashboard do gestor', () => {
  it('consulta por janela: junta indicadores, histórico, fila e previsão', () => {
    const view = toDashboardView(windowDashboard, NOW)

    expect(view.period).toEqual({ start: '2026-10', end: '2026-11' })
    expect(view.amount).toBe('160.00')
    expect(view.expenseCount).toBe(4)
    expect(view.categories).toEqual([
      { id: FOOD_ID, label: 'Alimentação', amount: '140.00', expenseCount: 3, share: 87.5 },
      { id: HOTEL_ID, label: 'Hospedagem', amount: '20.00', expenseCount: 1, share: 12.5 },
    ])
    expect(view.months.map((month) => [month.month, month.amount, month.expenseCount])).toEqual([
      ['2026-10', '100.00', 1],
      ['2026-11', '60.00', 3],
    ])
    expect(view.pendingCount).toBe(2)
    expect(view.pendingAmount).toBe('50.00')
    expect(view.averageApprovalSeconds).toBe(42120)
    expect(view.decidedTrips).toBe(3)
    expect(view.approvalByMonth).toEqual([])
    expect(view.forecastByCategory).toHaveLength(2)
    expect(view.nextMonthForecast).toBe('120.00')
  })

  it('fila: calcula a espera pela data de envio e põe a mais antiga primeiro', () => {
    const view = toDashboardView(windowDashboard, NOW)

    // O servidor não manda `waiting_seconds` na consulta por janela; `submitted_at` basta.
    expect(view.pendingTrips.map((trip) => [trip.id, trip.waitingSeconds, trip.expenseCount])).toEqual([
      ['trip-old', 5 * 86400, 2],
      ['trip-new', 86400, 1],
    ])
  })

  it('período fechado: usa os campos S6-06, calcula a participação e deixa a previsão de fora', () => {
    const view = toDashboardView(periodDashboard, NOW)

    expect(view.period).toEqual({ start: '2026-06', end: '2026-11' })
    expect(view.categories.map((item) => [item.label, item.share])).toEqual([
      ['Alimentação', 87.5],
      ['Hospedagem', 12.5],
    ])
    expect(view.months).toHaveLength(3)
    expect(view.pendingCount).toBe(3)
    expect(view.averageApprovalSeconds).toBe(42000)
    expect(view.approvalByMonth.map((item) => [item.month, item.decided_trips])).toEqual([
      ['2026-06', 0], ['2026-10', 2], ['2026-11', 1],
    ])
    expect(view.forecastByCategory).toEqual([])
    expect(view.nextMonthForecast).toBeNull()
  })

  it('período fechado: viagem sem data de envio vem antes das que têm', () => {
    const view = toDashboardView(periodDashboard, NOW)

    expect(view.pendingTrips.map((trip) => [trip.id, trip.waitingSeconds])).toEqual([
      ['trip-legacy', null],
      ['trip-old', 3 * 86400],
      ['trip-new', 86400],
    ])
  })

  it('recálculo: devolve o mesmo formato da janela, com a previsão nova', () => {
    const view = toDashboardView(recalculatedDashboard, NOW)

    expect(view.period).toEqual({ start: '2026-10', end: '2026-11' })
    expect(view.amount).toBe('160.00')
    expect(view.pendingCount).toBe(2)
    expect(view.nextMonthForecast).toBe('135.00')
  })

  it('só com os campos S6-13 (grupo A nulo), monta os mesmos indicadores', () => {
    const view = toDashboardView({
      ...recalculatedDashboard,
      period: null, amount: null, expense_count: null, by_category: [], by_month: [],
      pending_approval: null, approval_time: null,
    }, NOW)

    expect(view.period).toBeNull()
    expect(view.amount).toBe('160.00')
    expect(view.expenseCount).toBe(4)
    expect(view.pendingCount).toBe(2)
    expect(view.pendingAmount).toBe('50.00')
    expect(view.averageApprovalSeconds).toBe(42120)
    expect(view.decidedTrips).toBe(3)
    expect(view.months.map((month) => month.month)).toEqual(['2026-10', '2026-11'])
    expect(view.pendingTrips.map((trip) => trip.id)).toEqual(['trip-old', 'trip-new'])
    expect(view.nextMonthForecast).toBe('135.00')
  })

  it('resposta vazia vira um painel zerado, sem tempo médio', () => {
    const view = toDashboardView({ ...windowDashboard, amount: null, total_spent: null, expense_count: null, by_category: [], spending_by_category: [], by_month: [], spending_by_month: [], pending_approval: null, pending_approval_count: null, pending_approval_trips: [], approval_time: null, average_approval_time_hours: null, approved_trips_count: null, forecast_by_category: [], forecasts: [] }, NOW)

    expect(view).toMatchObject({ amount: '0.00', expenseCount: null, pendingCount: 0, pendingAmount: null, averageApprovalSeconds: null, decidedTrips: 0 })
    expect(view.categories).toEqual([])
    expect(view.pendingTrips).toEqual([])
  })
})

describe('série do gráfico de previsão', () => {
  it('soma o histórico mensal e a previsão de todas as categorias', () => {
    expect(buildChartSeries(windowDashboard)).toEqual([
      { month: '2026-10', amount: 100, kind: 'historical' },
      { month: '2026-11', amount: 60, kind: 'historical' },
      { month: '2026-12', amount: 120, kind: 'forecast' },
      { month: '2027-01', amount: 105, kind: 'forecast' },
    ])
  })

  it('limita histórico e previsão à categoria escolhida', () => {
    expect(buildChartSeries(windowDashboard, HOTEL_ID)).toEqual([
      { month: '2026-10', amount: 0, kind: 'historical' },
      { month: '2026-11', amount: 20, kind: 'historical' },
      { month: '2026-12', amount: 20, kind: 'forecast' },
      { month: '2027-01', amount: 15, kind: 'forecast' },
    ])
  })

  it('sem o histórico por categoria, usa a série mensal do período e nenhuma previsão', () => {
    expect(buildChartSeries(periodDashboard).map((point) => [point.month, point.amount, point.kind])).toEqual([
      ['2026-09', 10, 'historical'],
      ['2026-10', 100, 'historical'],
      ['2026-11', 50, 'historical'],
    ])
    expect(buildChartSeries(periodDashboard, FOOD_ID)).toEqual([])
  })
})
