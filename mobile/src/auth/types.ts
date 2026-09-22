export type BackendRole = 'super_admin' | 'admin' | 'financeiro' | 'colaborador'

export type AuthUser = {
  id: string
  name: string
  email: string
  role: BackendRole
  tenantId: string | null
  tenantName: string | null
  permissions?: string[]
}

export type LoginCredentials = {
  email: string
  password: string
  tenantCnpj?: string
  rememberMe: boolean
}

export type SessionTokens = {
  accessToken: string
  refreshToken: string
}

export interface TokenStorage {
  hydrate(): Promise<void>
  getAccessToken(): Promise<string | null>
  getRefreshToken(): Promise<string | null>
  set(tokens: SessionTokens, persist: boolean): Promise<void>
  setAccessToken(token: string): Promise<void>
  clear(): Promise<void>
  hasSession(): Promise<boolean>
  subscribeToClear(listener: () => void): () => void
}

export interface MobileAuthService {
  restoreSession(): Promise<AuthUser | null>
  login(credentials: LoginCredentials): Promise<AuthUser>
  logout(): Promise<void>
  subscribeToSessionClear(listener: () => void): () => void
}
