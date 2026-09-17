import { ApiError } from './errors'
import { MobileApiClient } from './api-client'
import { secureTokenStore } from './secure-token-store'
import type { AuthUser, BackendRole, LoginCredentials, MobileAuthService, TokenStorage } from './types'

type LoginResponse = {
  access_token: string
  refresh_token: string
  token_type: string
  expires_in: number
}

type MeResponse = {
  id: string
  name: string
  email: string
  role: string
  tenant_id: string | null
  tenant_name: string | null
}

const backendRoles: BackendRole[] = ['super_admin', 'admin', 'financeiro', 'colaborador']

function isBackendRole(role: string): role is BackendRole {
  return backendRoles.includes(role as BackendRole)
}

export class HttpMobileAuthService implements MobileAuthService {
  constructor(
    private readonly api = new MobileApiClient(),
    private readonly storage: TokenStorage = secureTokenStore,
  ) {}

  async restoreSession() {
    await this.storage.hydrate()
    if (!await this.storage.hasSession()) return null
    try {
      return await this.getCurrentUser()
    } catch {
      await this.storage.clear()
      return null
    }
  }

  async login(credentials: LoginCredentials) {
    await this.storage.clear()
    const response = await this.api.request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: credentials.email.trim().toLowerCase(),
        password: credentials.password,
        ...(credentials.tenantCnpj ? { tenant_cnpj: credentials.tenantCnpj } : {}),
      }),
      retryAfterRefresh: false,
    })
    await this.storage.set({
      accessToken: response.access_token,
      refreshToken: response.refresh_token,
    }, credentials.rememberMe)
    try {
      return await this.getCurrentUser()
    } catch (error) {
      await this.storage.clear()
      throw error
    }
  }

  private async getCurrentUser(): Promise<AuthUser> {
    const response = await this.api.request<MeResponse>('/auth/me', { authenticated: true })
    if (!isBackendRole(response.role)) {
      throw new ApiError('A API retornou um perfil de acesso desconhecido.', 502)
    }
    return {
      id: response.id,
      name: response.name,
      email: response.email,
      role: response.role,
      tenantId: response.tenant_id,
      tenantName: response.tenant_name,
    }
  }

  async logout() {
    const refreshToken = await this.storage.getRefreshToken()
    await this.storage.clear()
    if (!refreshToken) return
    try {
      await this.api.request('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: refreshToken }),
        retryAfterRefresh: false,
      })
    } catch {
      // The local protected session is already unavailable.
    }
  }

  subscribeToSessionClear(listener: () => void) {
    return this.storage.subscribeToClear(listener)
  }
}

export const mobileAuthService = new HttpMobileAuthService()
