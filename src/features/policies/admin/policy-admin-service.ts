import { ApiClient } from '../../auth/services/api-client'
import type { ReimbursementPolicy } from '../types'
import { auditEntryFromDto, type AuditEntry, type AuditEntryDto, type PolicyPatchInput, type PolicyWriteInput } from './types'

export interface PolicyAdminService {
  listPolicies(): Promise<ReimbursementPolicy[]>
  createPolicy(input: PolicyWriteInput): Promise<ReimbursementPolicy>
  updatePolicy(policyId: string, input: PolicyPatchInput): Promise<ReimbursementPolicy>
  deletePolicy(policyId: string): Promise<void>
  getEffectivePolicy(expenseDate: string): Promise<ReimbursementPolicy>
  listAudit(policyId?: string): Promise<AuditEntry[]>
}

type PolicyAdminApi = Pick<ApiClient, 'request'>

const policyPath = (policyId: string) => `/policies/${encodeURIComponent(policyId)}`

// Sem fallback de demonstração: 404 (sem política vigente), 409 (versão histórica) e 422
// chegam à tela com o `detail` do backend.
export class HttpPolicyAdminService implements PolicyAdminService {
  constructor(private readonly api: PolicyAdminApi = new ApiClient()) {}

  listPolicies() {
    return this.api.request<ReimbursementPolicy[]>('/policies', { authenticated: true })
  }

  createPolicy(input: PolicyWriteInput) {
    const body: PolicyWriteInput = { nome: input.nome.trim(), vigente_desde: input.vigente_desde, ativa: input.ativa }
    if (input.versao !== undefined) body.versao = input.versao
    return this.api.request<ReimbursementPolicy>('/policies', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify(body),
    })
  }

  updatePolicy(policyId: string, input: PolicyPatchInput) {
    const body: PolicyPatchInput = { ...input }
    if (body.nome !== undefined) body.nome = body.nome.trim()
    // O backend responde 422 a um PATCH vazio ("Informe ao menos um campo").
    if (Object.keys(body).length === 0) return Promise.reject(new Error('Informe ao menos um campo para atualizar.'))
    return this.api.request<ReimbursementPolicy>(policyPath(policyId), {
      method: 'PATCH',
      authenticated: true,
      body: JSON.stringify(body),
    })
  }

  async deletePolicy(policyId: string) {
    await this.api.request<void>(policyPath(policyId), { method: 'DELETE', authenticated: true })
  }

  getEffectivePolicy(expenseDate: string) {
    const params = new URLSearchParams({ expense_date: expenseDate })
    return this.api.request<ReimbursementPolicy>(`/policies/effective?${params}`, { authenticated: true })
  }

  async listAudit(policyId?: string) {
    const path = policyId ? `${policyPath(policyId)}/audit` : '/policies/audit'
    const entries = await this.api.request<AuditEntryDto[]>(path, { authenticated: true })
    return entries.map(auditEntryFromDto)
  }
}

export const policyAdminService: PolicyAdminService = new HttpPolicyAdminService()
