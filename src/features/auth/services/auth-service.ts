import type { AuthService, AuthUser, BackendRole, LoginCredentials } from '../types/auth'
import { isBackendRole } from '../access-control'
import { ApiError, ApiUnavailableError } from './auth-errors'
import { ApiClient, BROWSER_REFRESH_PATH } from './api-client'
import { DEMO_ACCESS_TOKEN, isDemoMode, isDemoSession } from './demo-mode'
import { tokenStore } from './token-store'

// O refresh token não vem no corpo: o servidor o grava num cookie httpOnly (`/auth/browser/login`).
type LoginResponse = {
  access_token: string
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
    demoUser: JSON.stringify(defaultDemoUser),
  })
  return defaultDemoUser
}

export class HttpAuthService implements AuthService {
  constructor(private readonly api = new ApiClient()) {}

  async login(_profile: Parameters<AuthService['login']>[0], credentials: LoginCredentials) {
    tokenStore.clear()
    try {
      const tokens = await this.api.request<LoginResponse>('/auth/browser/login', {
        method: 'POST',
        body: JSON.stringify({
          email: credentials.email.trim().toLowerCase(),
          password: credentials.password,
          ...(credentials.tenantCnpj ? { tenant_cnpj: credentials.tenantCnpj } : {}),
          // Cookie persistente (validade do refresh token) só com "Manter-me conectado".
          remember_me: Boolean(credentials.rememberMe),
        }),
        retryAfterRefresh: false,
      })
      tokenStore.set({ accessToken: tokens.access_token })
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
    // O servidor revoga a sessão pelo cookie de refresh, que só o navegador envia; o token CSRF
    // é lido antes de encerrar a sessão local.
    const hadServerSession = tokenStore.hasSession() && tokenStore.getDemoUser() === null
    const csrfToken = tokenStore.getCsrfToken()
    tokenStore.clear()
    if (!hadServerSession) return
    await this.api.request<void>(BROWSER_REFRESH_PATH, {
      method: 'DELETE',
      headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : undefined,
      retryAfterRefresh: false,
    })
  }

  hasSession() {
    return tokenStore.hasSession()
  }
}

export const authService: AuthService = new HttpAuthService()
