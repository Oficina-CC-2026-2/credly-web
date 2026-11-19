import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpAnalyticsService } from '../../analytics/services/analytics-service'
import { HttpApprovalService } from '../../approvals/services/approval-service'
import { HttpCategoryService } from '../../onboarding/categories/category-service'
import { HttpOnboardingService } from '../../onboarding/onboarding-service'
import { HttpPolicyService } from '../../policies/services/policy-service'
import { HttpPolicySimulationService } from '../../policies/simulation/policy-simulation-service'
import { HttpTenantService } from '../../tenants/services/tenant-service'
import { ApiClient } from './api-client'
import { ApiError, ApiUnavailableError } from './auth-errors'
import { HttpAuthService } from './auth-service'
import { demoFallback, isDemoMode, isDemoSession } from './demo-mode'
import { tokenStore } from './token-store'

const offline = () => ({ request: vi.fn().mockRejectedValue(new ApiUnavailableError()) })
const scope = { userId: 'user-1', tenantId: 'tenant-1' }
const simulation = { policyId: 'policy-1', categoryId: 'cat-1', amount: '500.00', expenseDate: '2026-11-01' }

// Cada chamada falha na API fora do ar; o modo demonstração decide se vira dado fictício.
const calls: Array<[string, () => Promise<unknown>]> = [
  ['categorias', () => new HttpCategoryService(offline()).list()],
  ['onboarding', () => new HttpOnboardingService(offline()).load(scope)],
  ['políticas', () => new HttpPolicyService(offline()).listPolicies()],
  ['regras', () => new HttpPolicyService(offline()).listRules('policy-default-1')],
  ['simulação', () => new HttpPolicySimulationService(offline()).simulate(simulation)],
  ['empresa', () => new HttpTenantService(offline()).getCurrentTenant()],
  ['empresas', () => new HttpTenantService(offline()).listTenants()],
  ['viagens do quadro', () => new HttpApprovalService(offline()).listTrips()],
  ['detalhe da viagem', () => new HttpApprovalService(offline()).getTripDetail('trip-1')],
  ['revisão da viagem', () => new HttpApprovalService(offline()).getTripReview('trip-1')],
  ['leitura da nota (OCR)', () => new HttpApprovalService(offline()).getExpenseOcr('exp-1')],
  ['foto da nota', () => new HttpApprovalService(offline()).readReceiptUrl('demo/receipts/hotel-joinville.jpg')],
  ['equipe', () => new HttpApprovalService(offline()).listTeamMembers()],
  ['aprovar viagem', () => new HttpApprovalService(offline()).approveTrip('trip-1')],
  ['dashboard do gestor', () => new HttpAnalyticsService(offline()).getDashboard({}, 'tenant-1')],
  ['dashboard do gestor por período', () => new HttpAnalyticsService(offline()).getDashboard({ from: '2026-06', to: '2026-11' }, 'tenant-1')],
  ['recálculo da previsão', () => new HttpAnalyticsService(offline()).recalculateForecasts('tenant-1')],
]

beforeEach(() => {
  tokenStore.clear()
})

afterEach(() => {
  vi.unstubAllEnvs()
  tokenStore.clear()
})

describe('VITE_DEMO_MODE desligado (padrão)', () => {
  it('não está ligado sem a variável', () => {
    expect(isDemoMode()).toBe(false)
  })

  it('só o valor "true" liga o modo', () => {
    vi.stubEnv('VITE_DEMO_MODE', '1')
    expect(isDemoMode()).toBe(false)
    vi.stubEnv('VITE_DEMO_MODE', 'true')
    expect(isDemoMode()).toBe(true)
  })

  it.each(calls)('%s: o erro da API chega à tela em vez de dados fictícios', async (_name, call) => {
    await expect(call()).rejects.toBeInstanceOf(ApiUnavailableError)
  })

  it('demoFallback repropaga o erro original', () => {
    const failure = new ApiError('falhou', 500)
    expect(() => demoFallback(failure, () => 'demo')).toThrow(failure)
  })

  it('token de demonstração residual não vira sessão de demonstração', () => {
    tokenStore.set({ accessToken: 'demo-access-token', refreshToken: 'demo-refresh-token', demoUser: '{}' })
    expect(isDemoSession()).toBe(false)
  })

  it('login com a API fora do ar falha e não cria sessão', async () => {
    const service = new HttpAuthService(new ApiClient('/api', vi.fn().mockRejectedValue(new TypeError('offline')) as typeof fetch))

    await expect(service.login('adminFinance', { email: 'admin@empresaa.com', password: '123456' }))
      .rejects.toBeInstanceOf(ApiUnavailableError)
    expect(tokenStore.hasSession()).toBe(false)
  })

  it('login com erro 5xx da API também chega à tela de login', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'erro' }), { status: 502 }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    await expect(service.login('adminFinance', { email: 'admin@empresaa.com', password: '123456' }))
      .rejects.toMatchObject({ status: 502 })
    expect(tokenStore.hasSession()).toBe(false)
  })
})

describe('VITE_DEMO_MODE=true', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_DEMO_MODE', 'true')
  })

  it.each(calls)('%s: a API fora do ar devolve dados de demonstração', async (_name, call) => {
    await expect(call()).resolves.toBeDefined()
  })

  it('viagem de demonstração traz comprovantes, leitura e foto da nota coerentes entre si', async () => {
    const service = new HttpApprovalService(offline())
    const { expenses } = await service.getTripDetail('trip-joinville-01')

    expect(expenses).toHaveLength(3)
    expect(expenses.every((expense) => expense.hasReceipt && expense.ocrStatus === 'concluido' && expense.objectKey?.startsWith('demo/receipts/'))).toBe(true)

    const review = await service.getTripReview('trip-joinville-01')
    expect(review.expenses.map((expense) => expense.receipt?.object_key)).toEqual(expenses.map((expense) => expense.objectKey))

    const ocr = await service.getExpenseOcr('exp-1')
    expect(ocr.extraction).toMatchObject({ amount: '890.00', confidence: '0.98' })

    const photo = await service.readReceiptUrl(expenses[0].objectKey ?? '')
    expect(photo).toMatch(/^data:image\/svg\+xml/)
    expect(decodeURIComponent(photo)).toContain('HOTEL JOINVILLE SUITES LTDA')
  })

  it('dashboard de demonstração vem marcado como tal', async () => {
    const dashboard = await new HttpAnalyticsService(offline()).getDashboard({}, 'tenant-1')
    expect(dashboard.usingDemoFallback).toBe(true)
  })

  it('login com a API fora do ar cria a sessão de demonstração', async () => {
    const service = new HttpAuthService(new ApiClient('/api', vi.fn().mockRejectedValue(new TypeError('offline')) as typeof fetch))

    const { user } = await service.login('adminFinance', { email: 'financeiro@empresaa.com', password: '123456' })

    expect(user).toMatchObject({ role: 'financeiro', tenantName: 'Empresa A' })
    expect(isDemoSession()).toBe(true)
    expect(await service.getCurrentUser()).toEqual(user)
  })

  it('credencial recusada (401) continua sendo erro, sem sessão de demonstração', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'inválido' }), { status: 401 }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    await expect(service.login('adminFinance', { email: 'admin@empresaa.com', password: 'errada' })).rejects.toBeDefined()
    expect(tokenStore.hasSession()).toBe(false)
  })

  it('a sessão de demonstração não é persistida para a próxima visita', async () => {
    const service = new HttpAuthService(new ApiClient('/api', vi.fn().mockRejectedValue(new TypeError('offline')) as typeof fetch))
    await service.login('adminFinance', { email: 'admin@empresaa.com', password: '123456' })

    expect(localStorage.getItem('credly:auth:refresh:v1')).toBeNull()
  })
})
