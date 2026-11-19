import { afterEach, describe, expect, it, vi } from 'vitest'
import { tokenStore } from '../../auth/services/token-store'
import { ApiError } from '../../auth/services/auth-errors'
import { periodDashboard, recalculatedDashboard, windowDashboard } from '../dashboard-fixtures'
import {
  buildDemoManagerDashboard,
  calculateWeightedMovingAverage,
  dashboardPath,
  DEMO_TENANT_B_ID,
  forecastWeightedMovingAverageSeries,
  HttpAnalyticsService,
} from './analytics-service'

// Chaves de topo de ManagerDashboardResponse (credly-server, analytics.py).
const CONTRACT_FIELDS = [
  'period', 'currency', 'amount', 'expense_count', 'by_category', 'by_month', 'pending_approval',
  'approval_time', 'tenant_id', 'total_spent', 'spending_by_category', 'spending_by_month',
  'pending_approval_count', 'pending_approval_trips', 'average_approval_time_hours',
  'approved_trips_count', 'forecasts', 'forecast_by_category',
].sort()

const MONEY = /^-?\d+\.\d{2}$/

afterEach(() => {
  vi.unstubAllEnvs()
  tokenStore.clear()
})

describe('GET /analytics/dashboard e POST /analytics/forecasts/recalculate', () => {
  it('sem período pede a janela móvel (months e horizon_months) e marca a resposta como real', async () => {
    const request = vi.fn().mockResolvedValue(windowDashboard)
    const result = await new HttpAnalyticsService({ request }).getDashboard({}, 'tenant-1')

    expect(request).toHaveBeenCalledWith('/analytics/dashboard?months=6&horizon_months=3', { authenticated: true })
    expect(result).toEqual({ ...windowDashboard, usingDemoFallback: false })
  })

  it('com período pede from e to em AAAA-MM, sem tenant na query', async () => {
    const request = vi.fn().mockResolvedValue(periodDashboard)
    const service = new HttpAnalyticsService({ request })
    await service.getDashboard({ from: '2026-06', to: '2026-11' })
    await service.getDashboard({ from: '', to: '2026-11' })
    await service.getDashboard({ from: '2026-06' })

    expect(request.mock.calls).toEqual([
      ['/analytics/dashboard?from=2026-06&to=2026-11', { authenticated: true }],
      ['/analytics/dashboard?to=2026-11', { authenticated: true }],
      ['/analytics/dashboard?from=2026-06', { authenticated: true }],
    ])
  })

  it('período vazio volta à janela móvel', () => {
    expect(dashboardPath()).toBe('/analytics/dashboard?months=6&horizon_months=3')
    expect(dashboardPath({ from: '', to: '' })).toBe('/analytics/dashboard?months=6&horizon_months=3')
  })

  it('renova a sessão ao receber 401 (não desliga o refresh como a tela antiga fazia)', async () => {
    const request = vi.fn().mockResolvedValue(windowDashboard)
    const service = new HttpAnalyticsService({ request })
    await service.getDashboard()
    await service.recalculateForecasts()

    for (const [, options] of request.mock.calls) expect(options).not.toHaveProperty('retryAfterRefresh')
  })

  it('recalcula com a janela e o horizonte padrão e devolve a resposta do servidor', async () => {
    const request = vi.fn().mockResolvedValue(recalculatedDashboard)
    const result = await new HttpAnalyticsService({ request }).recalculateForecasts('tenant-1')

    expect(request).toHaveBeenCalledWith('/analytics/forecasts/recalculate', {
      method: 'POST',
      authenticated: true,
      timeoutMs: 60_000,
      body: JSON.stringify({ window_months: 6, horizon_months: 3 }),
    })
    expect(result).toEqual({ ...recalculatedDashboard, usingDemoFallback: false })
  })

  it('erro da API chega à tela com o modo demonstração desligado', async () => {
    const failure = new ApiError('O mês inicial deve ser igual ou anterior ao final', 422)
    const request = vi.fn().mockRejectedValue(failure)
    const service = new HttpAnalyticsService({ request })

    await expect(service.getDashboard({ from: '2026-11', to: '2026-06' })).rejects.toBe(failure)
    await expect(service.recalculateForecasts()).rejects.toBe(failure)
  })
})

describe('tipos e exemplos seguem o contrato do servidor', () => {
  it.each([
    ['janela', windowDashboard],
    ['período', periodDashboard],
    ['recálculo', recalculatedDashboard],
  ])('resposta de exemplo (%s) tem exatamente as chaves do ManagerDashboardResponse', (_name, response) => {
    expect(Object.keys(response).sort()).toEqual(CONTRACT_FIELDS)
  })

  it('a consulta por período deixa vazios os campos preditivos', () => {
    expect(periodDashboard).toMatchObject({
      total_spent: null,
      spending_by_category: [],
      spending_by_month: [],
      pending_approval_count: null,
      pending_approval_trips: [],
      average_approval_time_hours: null,
      approved_trips_count: null,
      forecasts: [],
      forecast_by_category: [],
    })
  })

  it('valores monetários dos exemplos são texto com duas casas', () => {
    const amounts = [
      windowDashboard.amount, windowDashboard.total_spent, windowDashboard.pending_approval?.amount,
      ...windowDashboard.by_category.map((item) => item.amount),
      ...windowDashboard.spending_by_category.map((item) => item.total_amount),
      ...windowDashboard.forecast_by_category.flatMap((item) => [item.historical_monthly_average, item.next_month_predicted_amount]),
      ...windowDashboard.forecasts.map((item) => item.predicted_amount),
    ]
    for (const amount of amounts) expect(amount).toMatch(MONEY)
  })
})

describe('dados de demonstração', () => {
  it.each([[null], [DEMO_TENANT_B_ID]])('mantêm o esquema do servidor completo (tenant %s)', (tenantId) => {
    const demo = buildDemoManagerDashboard(tenantId)

    const { usingDemoFallback, ...response } = demo
    expect(usingDemoFallback).toBe(true)
    expect(Object.keys(response).sort()).toEqual(CONTRACT_FIELDS)
  })

  it('preenchem as duas metades do esquema de forma consistente', () => {
    const demo = buildDemoManagerDashboard()

    expect(demo.amount).toBe(demo.total_spent)
    expect(demo.amount).toMatch(MONEY)
    expect(demo.by_category.map((item) => item.amount)).toEqual(demo.spending_by_category.map((item) => item.total_amount))
    expect(demo.pending_approval?.count).toBe(demo.pending_approval_count)
    expect(demo.pending_approval?.oldest.map((trip) => trip.trip_id)).toEqual(demo.pending_approval_trips.map((trip) => trip.trip_id))
    expect(demo.approval_time?.decided_trips).toBe(demo.approved_trips_count)
    expect(demo.forecasts).toHaveLength(demo.forecast_by_category.reduce((sum, item) => sum + item.predictions.length, 0))
    expect(demo.period).toEqual({ start: '2026-05', end: '2026-10', timezone: 'America/Sao_Paulo' })
  })

  it('média móvel ponderada dá mais peso aos meses recentes', () => {
    expect(calculateWeightedMovingAverage([])).toBe(0)
    expect(calculateWeightedMovingAverage([1, 2, 3])).toBe(2.33)
    expect(forecastWeightedMovingAverageSeries([100, 100, 100], 3, 2)).toEqual([100, 100])
  })
})
