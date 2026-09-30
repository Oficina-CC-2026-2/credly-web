import { ApiClient } from '../../auth/services/api-client'
import { assertDemoSuccess, demoDelay, isSprint3Demo } from '../../sprint3/service-mode'
import type {
  PolicyRule,
  PolicyRulePatch,
  PolicyRuleWrite,
  ReimbursementPolicy,
} from '../types'

export interface PolicyService {
  listPolicies(): Promise<ReimbursementPolicy[]>
  listRules(policyId: string): Promise<PolicyRule[]>
  createRule(policyId: string, input: PolicyRuleWrite): Promise<PolicyRule>
  updateRule(policyId: string, ruleId: string, input: PolicyRulePatch): Promise<PolicyRule>
  deleteRule(policyId: string, ruleId: string): Promise<void>
}

type PolicyApi = Pick<ApiClient, 'request'>

export class HttpPolicyService implements PolicyService {
  constructor(private readonly api: PolicyApi = new ApiClient()) {}

  listPolicies() {
    return this.api.request<ReimbursementPolicy[]>('/policies', { authenticated: true })
  }

  listRules(policyId: string) {
    return this.api.request<PolicyRule[]>(`/policies/${policyId}/rules`, {
      authenticated: true,
    })
  }

  createRule(policyId: string, input: PolicyRuleWrite) {
    return this.api.request<PolicyRule>(`/policies/${policyId}/rules`, {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify(input),
    })
  }

  updateRule(policyId: string, ruleId: string, input: PolicyRulePatch) {
    return this.api.request<PolicyRule>(`/policies/${policyId}/rules/${ruleId}`, {
      method: 'PATCH',
      authenticated: true,
      body: JSON.stringify(input),
    })
  }

  deleteRule(policyId: string, ruleId: string) {
    return this.api.request<void>(`/policies/${policyId}/rules/${ruleId}`, {
      method: 'DELETE',
      authenticated: true,
    })
  }
}

const demoPolicy: ReimbursementPolicy = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', tenant_id: '11111111-1111-4111-8111-111111111111',
  nome: 'Política nacional', versao: 1, vigente_desde: '2026-09-30', ativa: true,
}

const demoRules: PolicyRule[] = [
  { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', policy_id: demoPolicy.id, category_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', tipo: 'limite_por_despesa', valor: '120.00', unidade: 'BRL' },
  { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', policy_id: demoPolicy.id, category_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', tipo: 'teto_por_viagem', valor: '1800.00', unidade: 'BRL' },
]

export class MockPolicyService implements PolicyService {
  private policies: ReimbursementPolicy[] = [{ ...demoPolicy }]
  private rules: PolicyRule[] = demoRules.map((rule) => ({ ...rule }))
  private async ready() { await demoDelay(); assertDemoSuccess() }
  async listPolicies() { await this.ready(); return this.policies.map((item) => ({ ...item })) }
  async listRules(policyId: string) { await this.ready(); return this.rules.filter((item) => item.policy_id === policyId).map((item) => ({ ...item })) }
  private version(policyId: string) {
    const current = this.policies.find((item) => item.id === policyId)
    if (!current) throw new Error('Política não encontrada.')
    if (!current.ativa) return current.id
    current.ativa = false
    const nextId = crypto.randomUUID()
    const next = { ...current, id: nextId, versao: Math.max(...this.policies.map((item) => item.versao)) + 1, vigente_desde: new Date().toISOString().slice(0, 10), ativa: true }
    this.policies.unshift(next)
    this.rules.push(...this.rules.filter((rule) => rule.policy_id === policyId).map((rule) => ({ ...rule, id: crypto.randomUUID(), policy_id: nextId })))
    return nextId
  }
  async createRule(policyId: string, input: PolicyRuleWrite) { await this.ready(); const targetPolicyId = this.version(policyId); const rule = { ...input, id: crypto.randomUUID(), policy_id: targetPolicyId }; this.rules.push(rule); return { ...rule } }
  async updateRule(policyId: string, ruleId: string, input: PolicyRulePatch) {
    await this.ready(); const targetPolicyId = this.version(policyId)
    const original = this.rules.find((item) => item.id === ruleId && item.policy_id === policyId)
    const target = this.rules.find((item) => item.policy_id === targetPolicyId && item.category_id === original?.category_id && item.tipo === original?.tipo)
    if (!target) throw new Error('Regra não encontrada.')
    Object.assign(target, input)
    if (target.tipo === 'categoria_nao_reembolsavel') target.valor = null
    return { ...target }
  }
  async deleteRule(policyId: string, ruleId: string) {
    await this.ready(); const targetPolicyId = this.version(policyId)
    const original = this.rules.find((item) => item.id === ruleId && item.policy_id === policyId)
    const target = this.rules.find((item) => item.policy_id === targetPolicyId && item.category_id === original?.category_id && item.tipo === original?.tipo)
    if (!target) throw new Error('Regra não encontrada.')
    this.rules = this.rules.filter((item) => item.id !== target.id)
  }
}

export const policyService: PolicyService = isSprint3Demo ? new MockPolicyService() : new HttpPolicyService()
