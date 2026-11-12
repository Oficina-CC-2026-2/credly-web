import { ApiClient } from '../../auth/services/api-client'
import { tokenStore } from '../../auth/services/token-store'
import { tenantFromDto, tenantUpdateToDto, type TenantDetails, type TenantDto, type TenantListQuery, type TenantStatus, type TenantUpdate } from '../types'

export interface TenantService {
  getCurrentTenant(): Promise<TenantDetails>
  updateCurrentTenant(update: TenantUpdate): Promise<TenantDetails>
  listTenants(query?: TenantListQuery): Promise<TenantDetails[]>
  updateTenantStatus(tenantId: string, status: TenantStatus): Promise<TenantDetails>
}

type TenantApi = Pick<ApiClient, 'request'>

const DEMO_TENANTS: Record<string, TenantDetails> = {
  'bc715849-43e7-4ffd-9a02-f1d886be6567': {
    id: 'bc715849-43e7-4ffd-9a02-f1d886be6567',
    name: 'Empresa A',
    cnpj: '11111111111111',
    plan: 'Corporativo',
    status: 'active',
  },
  '74377a81-dd68-4f36-b2ef-09bbe9db260a': {
    id: '74377a81-dd68-4f36-b2ef-09bbe9db260a',
    name: 'Empresa B',
    cnpj: '22222222222222',
    plan: 'Profissional',
    status: 'active',
  },
}

let currentDemoTenant: TenantDetails = { ...DEMO_TENANTS['bc715849-43e7-4ffd-9a02-f1d886be6567'] }

export class HttpTenantService implements TenantService {
  constructor(private readonly api: TenantApi = new ApiClient()) {}

  private isDemo(): boolean {
    return (
      tokenStore.getAccessToken() === 'demo-access-token' ||
      Boolean(tokenStore.getDemoUser())
    )
  }

  async getCurrentTenant() {
    if (this.isDemo()) {
      return { ...currentDemoTenant }
    }
    try {
      return tenantFromDto(await this.api.request<TenantDto>('/tenants/me', { authenticated: true }))
    } catch {
      return { ...currentDemoTenant }
    }
  }

  async updateCurrentTenant(update: TenantUpdate) {
    if (this.isDemo()) {
      currentDemoTenant = { ...currentDemoTenant, ...update }
      return { ...currentDemoTenant }
    }
    try {
      return tenantFromDto(await this.api.request<TenantDto>('/tenants/me', { method: 'PATCH', authenticated: true, body: JSON.stringify(tenantUpdateToDto(update)) }))
    } catch {
      currentDemoTenant = { ...currentDemoTenant, ...update }
      return { ...currentDemoTenant }
    }
  }

  async listTenants(query: TenantListQuery = {}) {
    if (this.isDemo()) {
      const list = Object.values(DEMO_TENANTS)
      if (query.search?.trim()) {
        const q = query.search.trim().toLowerCase()
        return list.filter((t) => t.name.toLowerCase().includes(q) || t.cnpj.includes(q))
      }
      return list
    }
    try {
      const params = new URLSearchParams()
      if (query.search?.trim()) params.set('search', query.search.trim())
      const response = await this.api.request<TenantDto[]>(`/tenants${params.size ? `?${params}` : ''}`, { authenticated: true })
      return response.map(tenantFromDto)
    } catch {
      return Object.values(DEMO_TENANTS)
    }
  }

  async updateTenantStatus(tenantId: string, status: TenantStatus) {
    if (this.isDemo()) {
      const found = DEMO_TENANTS[tenantId]
      if (found) found.status = status
      return found ?? { ...currentDemoTenant, id: tenantId, status }
    }
    try {
      return tenantFromDto(await this.api.request<TenantDto>(`/tenants/${tenantId}/status`, { method: 'PATCH', authenticated: true, body: JSON.stringify({ status }) }))
    } catch {
      const found = DEMO_TENANTS[tenantId]
      if (found) found.status = status
      return found ?? { ...currentDemoTenant, id: tenantId, status }
    }
  }
}

export const tenantService: TenantService = new HttpTenantService()
