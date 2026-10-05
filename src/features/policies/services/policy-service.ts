import { ApiClient } from '../../auth/services/api-client'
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

export const policyService: PolicyService = new HttpPolicyService()
