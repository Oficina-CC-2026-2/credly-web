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

export interface UserProfileCache {
  load(): Promise<AuthUser | null>
  save(user: AuthUser): Promise<void>
  clear(): Promise<void>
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
  /**
   * Troca o par de tokens da sessão ativa depois de um refresh. O servidor invalida o refresh
   * anterior na hora, então o par novo entra na memória por inteiro e de uma vez; já a
   * persistência grava o refresh antes do access. Sem sessão ativa (logout durante a
   * renovação) não faz nada, para não ressuscitar uma sessão encerrada.
   */
  rotate(tokens: SessionTokens): Promise<void>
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
