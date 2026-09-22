export type AuthProfile = 'collaborator' | 'adminFinance' | 'superadmin'

export type LoginCredentials = {
  email: string
  password: string
  tenantCnpj?: string
}

export type BackendRole = 'super_admin' | 'admin' | 'financeiro' | 'colaborador'

export type PermissionsSource = 'api' | 'demo-role-fallback'

export type AuthTenant = {
  id: string
  name: string | null
}

export type AuthUser = {
  id: string
  name: string
  email: string
  role: BackendRole
  tenantId: string | null
  tenantName: string | null
  permissions?: string[]
}

export type LoginResult = {
  user: AuthUser
}

export interface AuthService {
  login(profile: AuthProfile, credentials: LoginCredentials): Promise<LoginResult>
  getCurrentUser(): Promise<AuthUser>
  logout(): Promise<void>
  hasSession(): boolean
  requestPasswordRecovery(email: string): Promise<void>
  verifyRecoveryCode(email: string, code: string): Promise<void>
  resetPassword(email: string, newPassword: string): Promise<void>
}
