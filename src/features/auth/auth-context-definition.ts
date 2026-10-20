import { createContext } from 'react'
import type { AuthProfile, AuthUser, LoginCredentials } from './types/auth'

export type AuthContextValue = {
  user: AuthUser | null
  login(profile: AuthProfile, credentials: LoginCredentials): Promise<AuthUser>
  logout(): Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
