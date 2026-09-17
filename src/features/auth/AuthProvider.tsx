import { useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { AuthContext, type AuthContextValue } from './auth-context-definition'
import { authService } from './services/auth-service'
import { tokenStore } from './services/token-store'
import type { AuthUser } from './types/auth'

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AuthUser | null>(null)

  useEffect(() => tokenStore.subscribeToClear(() => setUser(null)), [])

  const value = useMemo<AuthContextValue>(() => ({
    user,
    async login(profile, credentials) {
      const result = await authService.login(profile, credentials)
      setUser(result.user)
      return result.user
    },
    async logout() {
      setUser(null)
      try { await authService.logout() } catch { /* a sessão local já foi encerrada */ }
    },
  }), [user])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
