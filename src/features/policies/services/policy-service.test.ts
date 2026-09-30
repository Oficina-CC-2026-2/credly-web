import { describe, expect, it, vi } from 'vitest'
import { HttpPolicyService } from './policy-service'

describe('PolicyService', () => {
  it('usa o client autenticado e preserva os contratos do backend', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ id: 'rule-1' })
      .mockResolvedValueOnce({ id: 'rule-1' })
      .mockResolvedValueOnce(undefined)
    const service = new HttpPolicyService({ request })
    const input = {
      category_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      tipo: 'limite_por_despesa' as const,
      valor: '80.00',
      unidade: 'BRL' as const,
    }

    await service.listPolicies()
    await service.listRules('policy-1')
    await service.createRule('policy-1', input)
    await service.updateRule('policy-1', 'rule-1', { valor: '90.00' })
    await service.deleteRule('policy-1', 'rule-1')

    expect(request).toHaveBeenNthCalledWith(1, '/policies', { authenticated: true })
    expect(request).toHaveBeenNthCalledWith(2, '/policies/policy-1/rules', { authenticated: true })
    expect(request).toHaveBeenNthCalledWith(3, '/policies/policy-1/rules', {
      method: 'POST', authenticated: true, body: JSON.stringify(input),
    })
    expect(request).toHaveBeenNthCalledWith(4, '/policies/policy-1/rules/rule-1', {
      method: 'PATCH', authenticated: true, body: JSON.stringify({ valor: '90.00' }),
    })
    expect(request).toHaveBeenNthCalledWith(5, '/policies/policy-1/rules/rule-1', {
      method: 'DELETE', authenticated: true,
    })
  })
})
