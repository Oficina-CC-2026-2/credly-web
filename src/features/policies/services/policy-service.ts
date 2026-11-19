import { ApiClient } from '../../auth/services/api-client'
import { demoFallback, isDemoSession } from '../../auth/services/demo-mode'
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

const DEMO_POLICIES: ReimbursementPolicy[] = [
  {
    id: 'policy-default-1',
    tenant_id: 'bc715849-43e7-4ffd-9a02-f1d886be6567',
    nome: 'Política Padrão de Reembolso',
    versao: 1,
    vigente_desde: '2026-05-01',
    ativa: true,
  },
]

let demoRules: PolicyRule[] = [
  {
    id: 'rule-1',
    policy_id: 'policy-default-1',
    category_id: 'cat-alim',
    tipo: 'limite_por_dia',
    valor: '100.00',
    unidade: 'BRL',
  },
  {
    id: 'rule-2',
    policy_id: 'policy-default-1',
    category_id: 'cat-alim',
    tipo: 'comprovante_obrigatorio',
    valor: '30.00',
    unidade: 'BRL',
  },
  {
    id: 'rule-3',
    policy_id: 'policy-default-1',
    category_id: 'cat-hosp',
    tipo: 'limite_por_despesa',
    valor: '350.00',
    unidade: 'BRL',
  },
  {
    id: 'rule-4',
    policy_id: 'policy-default-1',
    category_id: 'cat-hosp',
    tipo: 'comprovante_obrigatorio',
    valor: '0.01',
    unidade: 'BRL',
  },
  {
    id: 'rule-5',
    policy_id: 'policy-default-1',
    category_id: 'cat-tran',
    tipo: 'limite_por_despesa',
    valor: '150.00',
    unidade: 'BRL',
  },
]

export class HttpPolicyService implements PolicyService {
  constructor(private readonly api: PolicyApi = new ApiClient()) {}

  async listPolicies() {
    if (isDemoSession()) {
      return [...DEMO_POLICIES]
    }
    try {
      return await this.api.request<ReimbursementPolicy[]>('/policies', { authenticated: true })
    } catch (error) {
      return demoFallback(error, () => {
        return [...DEMO_POLICIES]
      })
    }
  }

  async listRules(policyId: string) {
    if (isDemoSession()) {
      return demoRules.filter((r) => r.policy_id === policyId || !policyId)
    }
    try {
      return await this.api.request<PolicyRule[]>(`/policies/${policyId}/rules`, {
        authenticated: true,
      })
    } catch (error) {
      return demoFallback(error, () => {
        return demoRules.filter((r) => r.policy_id === policyId || !policyId)
      })
    }
  }

  async createRule(policyId: string, input: PolicyRuleWrite) {
    if (isDemoSession()) {
      const created: PolicyRule = {
        id: `rule-${Date.now()}`,
        policy_id: policyId,
        category_id: input.category_id,
        tipo: input.tipo,
        valor: input.valor,
        unidade: 'BRL',
      }
      demoRules.push(created)
      return created
    }
    try {
      return await this.api.request<PolicyRule>(`/policies/${policyId}/rules`, {
        method: 'POST',
        authenticated: true,
        body: JSON.stringify(input),
      })
    } catch (error) {
      return demoFallback(error, () => {
        const created: PolicyRule = {
          id: `rule-${Date.now()}`,
          policy_id: policyId,
          category_id: input.category_id,
          tipo: input.tipo,
          valor: input.valor,
          unidade: 'BRL',
        }
        demoRules.push(created)
        return created
      })
    }
  }

  async updateRule(policyId: string, ruleId: string, input: PolicyRulePatch): Promise<PolicyRule> {
    if (isDemoSession()) {
      const found = demoRules.find((r) => r.id === ruleId)
      if (found) {
        if (input.tipo !== undefined) found.tipo = input.tipo
        if (input.valor !== undefined) found.valor = input.valor
        if (input.category_id !== undefined) found.category_id = input.category_id
      }
      return found ?? {
        id: ruleId,
        policy_id: policyId,
        category_id: input.category_id ?? 'cat-alim',
        tipo: input.tipo ?? 'limite_por_dia',
        valor: input.valor ?? '100.00',
        unidade: 'BRL',
      }
    }
    try {
      return await this.api.request<PolicyRule>(`/policies/${policyId}/rules/${ruleId}`, {
        method: 'PATCH',
        authenticated: true,
        body: JSON.stringify(input),
      })
    } catch (error) {
      return demoFallback(error, () => {
        const found = demoRules.find((r) => r.id === ruleId)
        return found ?? {
          id: ruleId,
          policy_id: policyId,
          category_id: input.category_id ?? 'cat-alim',
          tipo: input.tipo ?? 'limite_por_dia',
          valor: input.valor ?? '100.00',
          unidade: 'BRL',
        }
      })
    }
  }

  async deleteRule(policyId: string, ruleId: string) {
    if (isDemoSession()) {
      demoRules = demoRules.filter((r) => r.id !== ruleId)
      return
    }
    try {
      await this.api.request<void>(`/policies/${policyId}/rules/${ruleId}`, {
        method: 'DELETE',
        authenticated: true,
      })
    } catch (error) {
      return demoFallback(error, () => {
        demoRules = demoRules.filter((r) => r.id !== ruleId)
      })
    }
  }
}

export const policyService: PolicyService = new HttpPolicyService()
