import type { AuthService, AuthUser, LoginCredentials } from '../types/auth'
import { isBackendRole } from '../access-control'
import { UnsupportedOperationError } from './auth-errors'
import { ApiClient } from './api-client'
import { tokenStore } from './token-store'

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
  permissions?: unknown
}

function mapPermissions(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.some((permission) => typeof permission !== 'string')) {
    throw new Error('A API retornou permissões em um formato desconhecido.')
  }

  return [...new Set(
    value
      .map((permission) => permission.trim())
      .filter(Boolean),
  )]
}

export class HttpAuthService implements AuthService {
  constructor(private readonly api = new ApiClient()) {}

  async login(_profile: Parameters<AuthService['login']>[0], credentials: LoginCredentials) {
    tokenStore.clear()
    const tokens = await this.api.request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: credentials.email.trim().toLowerCase(),
        password: credentials.password,
        ...(credentials.tenantCnpj ? { tenant_cnpj: credentials.tenantCnpj } : {}),
      }),
      retryAfterRefresh: false,
    })
    tokenStore.set({ accessToken: tokens.access_token, refreshToken: tokens.refresh_token })
    try {
      return { user: await this.getCurrentUser() }
    } catch (error) {
      tokenStore.clear()
      throw error
    }
  }

  async getCurrentUser(): Promise<AuthUser> {
    const user = await this.api.request<MeResponse>('/auth/me', { authenticated: true })
    if (!isBackendRole(user.role)) {
      throw new Error('A API retornou um perfil de acesso desconhecido.')
    }
    const permissions = mapPermissions(user.permissions)
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      tenantId: user.tenant_id,
      tenantName: user.tenant_name,
      ...(permissions !== undefined ? { permissions } : {}),
    }
  }

  async logout(): Promise<void> {
    const refreshToken = tokenStore.getRefreshToken()
    tokenStore.clear()
    if (!refreshToken) return
    await this.api.request<void>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: refreshToken }),
      retryAfterRefresh: false,
    })
  }

  hasSession() {
    return tokenStore.hasSession()
  }

  async requestPasswordRecovery(): Promise<void> { throw new UnsupportedOperationError() }
  async verifyRecoveryCode(): Promise<void> { throw new UnsupportedOperationError() }
  async resetPassword(): Promise<void> { throw new UnsupportedOperationError() }
}

export const authService: AuthService = new HttpAuthService()
