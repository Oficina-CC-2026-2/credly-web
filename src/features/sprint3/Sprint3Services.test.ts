import { describe, expect, it, vi } from 'vitest'
import { HttpCategoryService } from '../onboarding/categories/category-service'
import { HttpInvitationService } from '../onboarding/invitations/invitation-service'
import { HttpOnboardingService, progressForStep } from '../onboarding/onboarding-service'
import { HttpPolicySimulationService } from '../policies/simulation/policy-simulation-service'
import { HttpTenantService } from '../tenants/services/tenant-service'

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

  it('S3-15 envia has_receipt quando informado e devolve applied_rules, alertas e violações do backend', async () => {
    const response = {
      status: 'violacao',
      reasons: ['Acima do limite'],
      warnings: ['Perto do limite diário'],
      violations: ['Acima do limite'],
      applied_rules: [{ id: 'r1', label: 'Alimentação: limite por despesa de R$ 80,00', outcome: 'Violada' }, { id: 'r2', label: 'Alimentação: comprovante obrigatório', outcome: 'Aprovada' }],
    }
    const request = vi.fn().mockResolvedValue(response)
    const service = new HttpPolicySimulationService({ request })
    const result = await service.simulate({ policyId: 'p1', categoryId: 'c1', amount: '120.00', expenseDate: '2026-09-30', hasReceipt: true })
    expect(request).toHaveBeenCalledWith('/policies/p1/simulate', { method: 'POST', authenticated: true, body: JSON.stringify({ category_id: 'c1', amount: '120.00', expense_date: '2026-09-30', has_receipt: true }) })
    expect(result).toEqual({
      status: 'violacao',
      reasons: ['Acima do limite'],
      warnings: ['Perto do limite diário'],
      violations: ['Acima do limite'],
      appliedRules: response.applied_rules,
      persisted: false,
    })

    await service.simulate({ policyId: 'p1', categoryId: 'c1', amount: '120.00', expenseDate: '2026-09-30', hasReceipt: false })
    expect(JSON.parse(request.mock.calls[1][1].body as string)).toMatchObject({ has_receipt: false })
  })

  it('S3-15 não inventa resultado quando a simulação falha', async () => {
    const request = vi.fn().mockRejectedValue(new Error('indisponível'))
    await expect(new HttpPolicySimulationService({ request }).simulate({ policyId: 'p1', categoryId: 'c1', amount: '20.00', expenseDate: '2026-09-30' })).rejects.toThrow('indisponível')
  })

  it('convites usam o contrato provisório autenticado', async () => {
    const dto = { invitation_id: 'i1', email: 'maria@empresa.com', role: 'user' as const, expires_at: '2026-10-08T12:00:00Z', message: 'Convite enviado' }
    const request = vi.fn().mockResolvedValue(dto)
    const service = new HttpInvitationService({ request })
    expect(await service.invite({ email: dto.email, role: dto.role })).toEqual({ email: dto.email, role: dto.role, id: 'i1', status: 'sent' })
    expect(request).toHaveBeenCalledWith('/users', { method: 'POST', authenticated: true, body: JSON.stringify({ email: dto.email, role: dto.role }) })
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
