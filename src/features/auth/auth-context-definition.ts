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
  login(profile: AuthProfile, credentials: LoginCredentials): Promise<AuthUser>
  logout(): Promise<void>
  refreshSession(): Promise<AuthUser | null>
  hasRole(...roles: BackendRole[]): boolean
  hasPermission(permission: string): boolean
}

export const AuthContext = createContext<AuthContextValue | null>(null)
