import { ApiError, InvalidCredentialsError } from './errors'
import type { components } from '../api/generated'
import { mobileApiClient } from './api-client'
import { hasValidTenantInvariant } from './access-control'
import { secureTokenStore } from './secure-token-store'
import type { AuthUser, BackendRole, LoginCredentials, MobileAuthService, TokenStorage } from './types'

type LoginResponse = components['schemas']['TokenResponse']
// Extensão opcional de permissões; não faz parte do Swagger atual.
type MeResponse = components['schemas']['MeResponse'] & { permissions?: unknown }

const backendRoles: BackendRole[] = ['super_admin', 'admin', 'financeiro', 'colaborador']

function isBackendRole(role: string): role is BackendRole {
  return backendRoles.includes(role as BackendRole)
}

function mapPermissions(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.some((permission) => typeof permission !== 'string')) {
    throw new ApiError('A API retornou permissões em um formato desconhecido.', 502)
  }

  return [...new Set(value.map((permission) => permission.trim()).filter(Boolean))]
}

export class HttpMobileAuthService implements MobileAuthService {
  constructor(
    private readonly api = mobileApiClient,
    private readonly storage: TokenStorage = secureTokenStore,
  ) {}

  async restoreSession() {
    try {
      await this.storage.hydrate()
      if (!await this.storage.hasSession()) return null
      return await this.getCurrentUser()
    } catch (error) {
      const invalidSession = error instanceof InvalidCredentialsError ||
        (error instanceof ApiError && [401, 403, 404].includes(error.status))
      if (!invalidSession) throw error
      try {
        await this.storage.clear()
      } catch {
        // A memória local já foi limpa; falhas nativas não devem travar o app.
      }
      return null
    }
  }

  async login(credentials: LoginCredentials) {
    await this.storage.clear()
    const body: components['schemas']['LoginRequest'] = {
      email: credentials.email.trim().toLowerCase(),
      password: credentials.password,
      ...(credentials.tenantCnpj ? { tenant_cnpj: credentials.tenantCnpj } : {}),
    }
    const response = await this.api.request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
      retryAfterRefresh: false,
    })
    if (!response.access_token || !response.refresh_token) {
      throw new ApiError('A API retornou uma sessão inválida.', 502)
    }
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
    const user: AuthUser = {
      id: response.id,
      name: response.name,
      email: response.email,
      role: response.role,
      tenantId: response.tenant_id,
      tenantName: response.tenant_name,
      permissions: mapPermissions(response.permissions),
    }
    if (!hasValidTenantInvariant(user)) {
      throw new ApiError('A API retornou uma sessão com escopo de tenant inválido.', 502)
    }
    return user
  }

  async logout() {
    const refreshToken = await this.storage.getRefreshToken()
    await this.storage.clear()
    if (!refreshToken) return
    try {
      await this.api.request('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: refreshToken } satisfies components['schemas']['RefreshRequest']),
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
