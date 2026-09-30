import { ApiClient } from '../../auth/services/api-client'
import { assertDemoSuccess, demoDelay, isSprint3Demo } from '../../sprint3/service-mode'
import { demoTenants } from '../fixtures'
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

export class MockTenantService implements TenantService {
  private tenants: TenantDetails[]
  constructor(initial: readonly TenantDetails[] = demoTenants) { this.tenants = initial.map((tenant) => ({ ...tenant })) }
  private async ready() { await demoDelay(); assertDemoSuccess() }
  async getCurrentTenant() { await this.ready(); return { ...this.tenants[0] } }
  async updateCurrentTenant(update: TenantUpdate) { await this.ready(); this.tenants[0] = { ...this.tenants[0], name: update.name.trim() }; return { ...this.tenants[0] } }
  async listTenants(query: TenantListQuery = {}) {
    await this.ready()
    const search = query.search?.trim().toLocaleLowerCase('pt-BR') ?? ''
    return this.tenants.filter((tenant) => !search || tenant.name.toLocaleLowerCase('pt-BR').includes(search) || tenant.cnpj.includes(search.replace(/\D/g, ''))).map((tenant) => ({ ...tenant }))
  }
  async updateTenantStatus(tenantId: string, status: TenantStatus) { await this.ready(); const index = this.tenants.findIndex((tenant) => tenant.id === tenantId); if (index < 0) throw new Error('Tenant não encontrado.'); this.tenants[index] = { ...this.tenants[index], status }; return { ...this.tenants[index] } }
}

export const tenantService: TenantService = isSprint3Demo ? new MockTenantService() : new HttpTenantService()
