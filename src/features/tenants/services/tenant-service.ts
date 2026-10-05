import { ApiClient } from '../../auth/services/api-client'
import { tenantFromDto, tenantUpdateToDto, type TenantDetails, type TenantDto, type TenantListQuery, type TenantStatus, type TenantUpdate } from '../types'

export interface TenantService {
  getCurrentTenant(): Promise<TenantDetails>
  updateCurrentTenant(update: TenantUpdate): Promise<TenantDetails>
  listTenants(query?: TenantListQuery): Promise<TenantDetails[]>
  updateTenantStatus(tenantId: string, status: TenantStatus): Promise<TenantDetails>
}

type TenantApi = Pick<ApiClient, 'request'>

export class HttpTenantService implements TenantService {
  constructor(private readonly api: TenantApi = new ApiClient()) {}
  async getCurrentTenant() { return tenantFromDto(await this.api.request<TenantDto>('/tenants/me', { authenticated: true })) }
  async updateCurrentTenant(update: TenantUpdate) { return tenantFromDto(await this.api.request<TenantDto>('/tenants/me', { method: 'PATCH', authenticated: true, body: JSON.stringify(tenantUpdateToDto(update)) })) }
  async listTenants(query: TenantListQuery = {}) {
    const params = new URLSearchParams()
    if (query.search?.trim()) params.set('search', query.search.trim())
    const response = await this.api.request<TenantDto[]>(`/tenants${params.size ? `?${params}` : ''}`, { authenticated: true })
    return response.map(tenantFromDto)
  }
  async updateTenantStatus(tenantId: string, status: TenantStatus) { return tenantFromDto(await this.api.request<TenantDto>(`/tenants/${tenantId}/status`, { method: 'PATCH', authenticated: true, body: JSON.stringify({ status }) })) }
}

export const tenantService: TenantService = new HttpTenantService()
