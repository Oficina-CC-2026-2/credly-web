import type { ApiLoginRequest, ApiLogoutRequest, ApiMe, ApiTokenResponse } from '../api/contract'
import { InvalidSessionError, isTransientError } from './errors'
import { mobileApiClient } from './api-client'
import { hasValidTenantInvariant } from './access-control'
import { secureTokenStore } from './secure-token-store'
import type { AuthUser, BackendRole, LoginCredentials, MobileAuthService, TokenStorage, UserProfileCache } from './types'
import { asyncUserCache } from './user-cache'

/**
 * `GET /auth/me` não publica `permissions` no contrato atual: o app cai nas permissões
 * do perfil (`usesRoleFallback`). O campo extra é lido só se um backend futuro o enviar.
 */
type MeResponse = ApiMe & { permissions?: unknown }

const backendRoles: BackendRole[] = ['super_admin', 'admin', 'financeiro', 'colaborador']

function isBackendRole(role: string): role is BackendRole {
  return backendRoles.includes(role as BackendRole)
}

function mapPermissions(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.some((permission) => typeof permission !== 'string')) {
    throw new InvalidSessionError('A API retornou permissões em um formato desconhecido.')
  }

  return [...new Set(value.map((permission) => permission.trim()).filter(Boolean))]
}

export class HttpMobileAuthService implements MobileAuthService {
  constructor(
    private readonly api = mobileApiClient,
    private readonly storage: TokenStorage = secureTokenStore,
    private readonly profile: UserProfileCache = asyncUserCache,
  ) {}

  /**
   * Devolve o usuário, `null` sem sessão salva ou com sessão recusada pelo servidor.
   * Quando só não foi possível validar (rede, timeout, 5xx) os tokens ficam no SecureStore e:
   * com a identidade da última validação guardada no aparelho, o app abre offline com ela
   * (a fila de pendências sincroniza quando a rede volta); sem ela, rejeita e o app
   * oferece tentar de novo.
   */
  async restoreSession() {
    try {
      await this.storage.hydrate()
      if (!await this.storage.hasSession()) {
        await this.profile.clear().catch(() => undefined)
        return null
      }
      const user = await this.getCurrentUser()
      await this.profile.save(user).catch(() => undefined)
      return user
    } catch (error) {
      if (isTransientError(error)) {
        const cached = await this.profile.load().catch(() => null)
        if (cached && hasValidTenantInvariant(cached) && await this.storage.hasSession()) return cached
        throw error
      }
      try {
        await this.storage.clear()
      } catch {
        // A memória local já foi limpa; falhas nativas não devem travar o app.
      }
      await this.profile.clear().catch(() => undefined)
      return null
    }
  }

  async login(credentials: LoginCredentials) {
    await this.storage.clear()
    await this.profile.clear().catch(() => undefined)
    const body: ApiLoginRequest = {
      email: credentials.email.trim().toLowerCase(),
      password: credentials.password,
      ...(credentials.tenantCnpj ? { tenant_cnpj: credentials.tenantCnpj } : {}),
    }
    const response = await this.api.request<ApiTokenResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
      retryAfterRefresh: false,
    })
    await this.storage.set({
      accessToken: response.access_token,
      refreshToken: response.refresh_token,
    }, credentials.rememberMe)
    try {
      const user = await this.getCurrentUser()
      await this.profile.save(user).catch(() => undefined)
      return user
    } catch (error) {
      await this.storage.clear()
      throw error
    }
  }

  private async getCurrentUser(): Promise<AuthUser> {
    const response = await this.api.request<MeResponse>('/auth/me', { authenticated: true })
    if (!isBackendRole(response.role)) {
      throw new InvalidSessionError('A API retornou um perfil de acesso desconhecido.')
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
      throw new InvalidSessionError('A API retornou uma sessão com escopo de tenant inválido.')
    }
    return user
  }

  async logout() {
    const refreshToken = await this.storage.getRefreshToken()
    await this.storage.clear()
    await this.profile.clear().catch(() => undefined)
    if (!refreshToken) return
    try {
      const body: ApiLogoutRequest = { refresh_token: refreshToken }
      await this.api.request('/auth/logout', {
        method: 'POST',
        body: JSON.stringify(body),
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
