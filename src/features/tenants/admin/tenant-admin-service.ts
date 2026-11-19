import { ApiClient } from '../../auth/services/api-client'
import { onlyDigits } from '../cnpj'
import { tenantFromDto, type TenantDetails, type TenantDto } from '../types'

export type TenantCreateInput = { name: string; cnpj: string; plan: string }
export type TenantEditInput = { name?: string; cnpj?: string; plan?: string }

export type AdminInvitation = { id: string; tenantId: string; email: string; expiresAt: string }
type InvitationDto = { id: string; tenant_id: string; email: string; expires_at: string; message?: string }

export interface TenantAdminService {
  listTenants(search?: string): Promise<TenantDetails[]>
  createTenant(input: TenantCreateInput): Promise<TenantDetails>
  updateTenant(tenantId: string, input: TenantEditInput): Promise<TenantDetails>
  inviteAdmin(tenantId: string, email: string): Promise<AdminInvitation>
  resendAdminInvite(tenantId: string, email: string): Promise<AdminInvitation>
}

type TenantAdminApi = Pick<ApiClient, 'request'>

function invitationFromDto(dto: InvitationDto): AdminInvitation {
  return { id: dto.id, tenantId: dto.tenant_id, email: dto.email, expiresAt: dto.expires_at }
}

// Sem fallback de demonstração: 409 (CNPJ duplicado, convite já aceito) e 422 (CNPJ inválido)
// chegam à tela com o `detail` do backend.
export class HttpTenantAdminService implements TenantAdminService {
  constructor(private readonly api: TenantAdminApi = new ApiClient()) {}

  async listTenants(search = '') {
    const params = new URLSearchParams()
    if (search.trim()) params.set('search', search.trim())
    const response = await this.api.request<TenantDto[]>(`/tenants${params.size ? `?${params}` : ''}`, { authenticated: true })
    return response.map(tenantFromDto)
  }

  async createTenant({ name, cnpj, plan }: TenantCreateInput) {
    return tenantFromDto(await this.api.request<TenantDto>('/tenants', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ name: name.trim(), cnpj: onlyDigits(cnpj), plan: plan.trim() || 'free' }),
    }))
  }

  async updateTenant(tenantId: string, { name, cnpj, plan }: TenantEditInput) {
    const body: TenantEditInput = {}
    if (name !== undefined) body.name = name.trim()
    if (cnpj !== undefined) body.cnpj = onlyDigits(cnpj)
    if (plan !== undefined) body.plan = plan.trim()
    // O backend responde 422 a um PATCH vazio.
    if (Object.keys(body).length === 0) throw new Error('Informe ao menos um campo para atualizar.')
    return tenantFromDto(await this.api.request<TenantDto>(`/tenants/${encodeURIComponent(tenantId)}`, {
      method: 'PATCH',
      authenticated: true,
      body: JSON.stringify(body),
    }))
  }

  async inviteAdmin(tenantId: string, email: string) {
    return invitationFromDto(await this.api.request<InvitationDto>('/invites', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ tenant_id: tenantId, email: email.trim().toLowerCase() }),
    }))
  }

  async resendAdminInvite(tenantId: string, email: string) {
    return invitationFromDto(await this.api.request<InvitationDto>('/invites/resend', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ tenant_id: tenantId, email: email.trim().toLowerCase() }),
    }))
  }
}

export const tenantAdminService: TenantAdminService = new HttpTenantAdminService()
