import { describe, expect, it, vi } from 'vitest'
import { HttpCategoryService } from '../onboarding/categories/category-service'
import { HttpInvitationService } from '../onboarding/invitations/invitation-service'
import { HttpOnboardingService, LocalOnboardingService, progressForStep } from '../onboarding/onboarding-service'
import { HttpPolicySimulationService, MockPolicySimulationService } from '../policies/simulation/policy-simulation-service'
import { HttpTenantService, MockTenantService } from '../tenants/services/tenant-service'

describe('contratos HTTP provisórios da Sprint 3', () => {
  it('S3-03 usa /tenants/me sem tenant arbitrário', async () => {
    const request = vi.fn().mockResolvedValue({ id: 't1', name: 'Empresa', cnpj: '12345678000190', plan: 'free', status: 'active' })
    const service = new HttpTenantService({ request })
    await service.getCurrentTenant(); await service.updateCurrentTenant({ name: ' Novo nome ' })
    expect(request).toHaveBeenNthCalledWith(1, '/tenants/me', { authenticated: true })
    expect(request).toHaveBeenNthCalledWith(2, '/tenants/me', { method: 'PATCH', authenticated: true, body: JSON.stringify({ name: 'Novo nome' }) })
  })

  it('S3-07 lista e altera status com o payload isolado', async () => {
    const request = vi.fn().mockResolvedValue([])
    const service = new HttpTenantService({ request })
    await service.listTenants({ search: 'Acme' }); await service.updateTenantStatus('t1', 'suspended')
    expect(request).toHaveBeenNthCalledWith(1, '/tenants?search=Acme', { authenticated: true })
    expect(request).toHaveBeenNthCalledWith(2, '/tenants/t1/status', { method: 'PATCH', authenticated: true, body: JSON.stringify({ status: 'suspended' }) })
  })

  it('categorias usam CRUD autenticado em adaptador isolado', async () => {
    const request = vi.fn().mockResolvedValue([])
    const service = new HttpCategoryService({ request })
    await service.list(); await service.create({ name: ' Alimentação ' }); await service.setActive('c1', false); await service.remove('c1')
    expect(request).toHaveBeenNthCalledWith(1, '/categories', { authenticated: true })
    expect(request).toHaveBeenNthCalledWith(2, '/categories', { method: 'POST', authenticated: true, body: JSON.stringify({ name: 'Alimentação' }) })
    expect(request).toHaveBeenNthCalledWith(3, '/categories/c1', { method: 'PATCH', authenticated: true, body: JSON.stringify({ active: false }) })
    expect(request).toHaveBeenNthCalledWith(4, '/categories/c1', { method: 'DELETE', authenticated: true })
  })

  it('S3-15 envia o DTO provisório sem persistência', async () => {
    const request = vi.fn().mockResolvedValue({ status: 'conforme', reasons: ['ok'] })
    const service = new HttpPolicySimulationService({ request })
    const result = await service.simulate({ policyId: 'p1', categoryId: 'c1', amount: '20.00', expenseDate: '2026-09-30', description: ' Almoço ' })
    expect(request).toHaveBeenCalledWith('/policies/p1/simulate', { method: 'POST', authenticated: true, body: JSON.stringify({ category_id: 'c1', amount: '20.00', expense_date: '2026-09-30', description: 'Almoço' }) })
    expect(result.persisted).toBe(false)
  })

  it('convites usam o contrato provisório autenticado', async () => {
    const dto = { id: 'i1', name: 'Maria', email: 'maria@empresa.com', role: 'financeiro' as const, status: 'sent' as const }
    const request = vi.fn().mockResolvedValue(dto)
    const service = new HttpInvitationService({ request })
    expect(await service.invite({ name: dto.name, email: dto.email, role: dto.role })).toEqual(dto)
    expect(request).toHaveBeenCalledWith('/users/invitations', { method: 'POST', authenticated: true, body: JSON.stringify({ name: dto.name, email: dto.email, role: dto.role }) })
  })

  it('onboarding usa endpoints provisórios centralizados', async () => {
    const progress = progressForStep('categorias', 1, ['empresa'])
    const request = vi.fn().mockResolvedValue(progress)
    const service = new HttpOnboardingService({ request })
    await service.load({ userId: 'u1', tenantId: 't1' }); await service.save({ userId: 'u1', tenantId: 't1' }, progress); await service.complete({ userId: 'u1', tenantId: 't1' }); await service.reset({ userId: 'u1', tenantId: 't1' })
    expect(request).toHaveBeenNthCalledWith(1, '/onboarding/me', { authenticated: true })
    expect(request).toHaveBeenNthCalledWith(2, '/onboarding/me', { method: 'PATCH', authenticated: true, body: JSON.stringify(progress) })
    expect(request).toHaveBeenNthCalledWith(3, '/onboarding/me/complete', { method: 'POST', authenticated: true })
    expect(request).toHaveBeenNthCalledWith(4, '/onboarding/me', { method: 'DELETE', authenticated: true })
  })
})

describe('mocks explícitos', () => {
  it('mantém tenant e status durante a sessão', async () => {
    const service = new MockTenantService([{ id: 't1', name: 'Empresa', cnpj: '12345678000190', plan: 'free', status: 'active' }])
    await service.updateCurrentTenant({ name: 'Empresa Nova' }); await service.updateTenantStatus('t1', 'suspended')
    expect(await service.getCurrentTenant()).toMatchObject({ name: 'Empresa Nova', status: 'suspended' })
  })

  it('separa progresso por usuário e tenant e permite reinício', async () => {
    const values = new Map<string, string>()
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
    const service = new LocalOnboardingService(storage)
    const first = { userId: 'u1', tenantId: 't1' }; const second = { userId: 'u2', tenantId: 't1' }
    await service.save(first, progressForStep('politica', 2, ['empresa', 'categorias']))
    expect((await service.load(first))?.currentStep).toBe('politica'); expect((await service.load(second))?.currentStep).toBe('empresa')
    await service.reset(first); expect((await service.load(first))?.currentStep).toBe('empresa')
  })

  it.each([['50.00', 'conforme'], ['150.00', 'alerta'], ['800.00', 'violacao']] as const)('simula %s como %s de forma determinística', async (amount, status) => {
    const result = await new MockPolicySimulationService().simulate({ policyId: 'p1', categoryId: 'c1', amount, expenseDate: '2026-09-30' })
    expect(result.status).toBe(status); expect(result.persisted).toBe(false)
  })
})
