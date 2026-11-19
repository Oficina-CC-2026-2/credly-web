import type { AuthService, AuthUser, BackendRole, LoginCredentials } from '../types/auth'
import { isBackendRole } from '../access-control'
import { ApiError, ApiUnavailableError, UnsupportedOperationError } from './auth-errors'
import { ApiClient } from './api-client'
import { DEMO_ACCESS_TOKEN, DEMO_REFRESH_TOKEN, isDemoMode, isDemoSession } from './demo-mode'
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

// Usuário da sessão de demonstração; se o JSON guardado estiver inválido, cai no padrão.
function currentDemoUser(): AuthUser {
  const raw = tokenStore.getDemoUser()
  if (raw) {
    try { return JSON.parse(raw) as AuthUser } catch { /* JSON inválido: usa o usuário padrão */ }
  }
  const defaultDemoUser: AuthUser = {
    id: '00000000-0000-0000-0000-000000000101',
    name: 'Admin A',
    email: 'admin@empresaa.com',
    role: 'admin',
    tenantId: 'bc715849-43e7-4ffd-9a02-f1d886be6567',
    tenantName: 'Empresa A',
  }
  tokenStore.set({
    accessToken: DEMO_ACCESS_TOKEN,
    refreshToken: DEMO_REFRESH_TOKEN,
    demoUser: JSON.stringify(defaultDemoUser),
  })
  return defaultDemoUser
}

export class HttpAuthService implements AuthService {
  constructor(private readonly api = new ApiClient()) {}

  async login(_profile: Parameters<AuthService['login']>[0], credentials: LoginCredentials) {
    tokenStore.clear()
    try {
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
    } catch (error) {
      const isProxyOrNetworkOffline =
        error instanceof ApiUnavailableError ||
        (error instanceof ApiError && error.status >= 500)
      // Sem VITE_DEMO_MODE=true, a falha da API chega à tela de login.
      if (!isProxyOrNetworkOffline || !isDemoMode()) {
        throw error
      }

      // Modo demonstração: sessão fictícia quando a API não estiver rodando
      const email = credentials.email.trim().toLowerCase()
      const isSuper = email.includes('super') || email === 'admin@credly.com'
      const isFin = email.includes('financeiro')
      const isColab = email.includes('colaborador')
      const isTenantB =
        email.includes('empresab') ||
        credentials.tenantCnpj?.replace(/\D/g, '') === '22222222222222'
      const role: BackendRole = isSuper
        ? 'super_admin'
        : isFin
          ? 'financeiro'
          : isColab
            ? 'colaborador'
            : 'admin'
      const fallbackUser: AuthUser = {
        id: isTenantB
          ? '00000000-0000-0000-0000-000000000201'
          : '00000000-0000-0000-0000-000000000101',
        name: isSuper
          ? 'Super Admin'
          : isFin
            ? isTenantB
              ? 'Financeiro B'
              : 'Financeiro A'
            : isColab
              ? isTenantB
                ? 'Colaborador B'
                : 'Colaborador A'
              : isTenantB
                ? 'Admin B'
                : 'Admin A',
        email,
        role,
        tenantId: isSuper
          ? null
          : isTenantB
            ? '74377a81-dd68-4f36-b2ef-09bbe9db260a'
            : 'bc715849-43e7-4ffd-9a02-f1d886be6567',
        tenantName: isSuper ? null : isTenantB ? 'Empresa B' : 'Empresa A',
      }
      tokenStore.set({
        accessToken: DEMO_ACCESS_TOKEN,
        refreshToken: DEMO_REFRESH_TOKEN,
        demoUser: JSON.stringify(fallbackUser),
      })
      return { user: fallbackUser }
    }
  }

  async getCurrentUser(): Promise<AuthUser> {
    if (isDemoSession()) return currentDemoUser()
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
    if (!refreshToken || refreshToken === DEMO_REFRESH_TOKEN) return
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
