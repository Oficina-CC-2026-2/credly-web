import { createContext } from 'react'
import type {
  AuthProfile,
  AuthTenant,
  AuthUser,
  BackendRole,
  LoginCredentials,
  PermissionsSource,
} from './types/auth'

export type AuthContextValue = {
  user: AuthUser | null
  tenant: AuthTenant | null
  role: BackendRole | null
  permissions: readonly string[]
  permissionsSource: PermissionsSource | null
  isAuthenticated: boolean
  isLoading: boolean
  // A sessão persistida não pôde ser validada por falha de rede, timeout ou 5xx: os
  // tokens continuam salvos e `refreshSession` tenta de novo.
  sessionUnavailable?: boolean
  // O servidor deixou de aceitar a sessão que estava aberta: as rotas protegidas levam ao
  // login com "Sua sessão expirou" (e não com "E-mail ou senha inválidos").
  sessionExpired?: boolean
  login(profile: AuthProfile, credentials: LoginCredentials): Promise<AuthUser>
  logout(): Promise<void>
  refreshSession(): Promise<AuthUser | null>
  hasRole(...roles: BackendRole[]): boolean
  hasPermission(permission: string): boolean
}

export const AuthContext = createContext<AuthContextValue | null>(null)
