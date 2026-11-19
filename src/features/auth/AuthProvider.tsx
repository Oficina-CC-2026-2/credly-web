import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react'
import { resolvePermissions } from './access-control'
import { AuthContext, type AuthContextValue } from './auth-context-definition'
import { isTransientAuthError } from './services/auth-errors'
import { authService } from './services/auth-service'
import { tokenStore } from './services/token-store'
import type { AuthUser } from './types/auth'

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(() => authService.hasSession())
  const [sessionUnavailable, setSessionUnavailable] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    if (!authService.hasSession()) {
      setUser(null)
      setSessionUnavailable(false)
      setIsLoading(false)
      return null
    }

    setIsLoading(true)
    try {
      const currentUser = await authService.getCurrentUser()
      setUser(currentUser)
      setSessionUnavailable(false)
      return currentUser
    } catch (error) {
      if (isTransientAuthError(error)) {
        // Rede fora, timeout ou 5xx: o refresh token continua válido no servidor. Mantém
        // os tokens e oferece tentar de novo em vez de mandar a pessoa digitar a senha.
        setSessionUnavailable(true)
      } else {
        tokenStore.clear()
        setUser(null)
      }
      throw error
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const unsubscribe = tokenStore.subscribeToClear((reason) => {
      setUser(null)
      setSessionUnavailable(false)
      // Só o servidor recusar a sessão conta como expirada; sair pelo botão ou trocar de
      // conta não mostra o aviso no login.
      setSessionExpired(reason === 'expired')
      setIsLoading(false)
    })

    const restoreTimer = authService.hasSession()
      ? globalThis.setTimeout(() => {
          void refreshSession().catch(() => undefined)
        }, 0)
      : null

    return () => {
      if (restoreTimer !== null) globalThis.clearTimeout(restoreTimer)
      unsubscribe()
    }
  }, [refreshSession])

  const login = useCallback<AuthContextValue['login']>(async (profile, credentials) => {
    const result = await authService.login(profile, credentials)
    setUser(result.user)
    setSessionUnavailable(false)
    setSessionExpired(false)
    return result.user
  }, [])

  const logout = useCallback(async () => {
    setUser(null)
    setSessionExpired(false)
    setIsLoading(false)
    try { await authService.logout() } catch { /* a sessão local já foi encerrada */ }
  }, [])

  const access = useMemo<Pick<AuthContextValue, 'permissions' | 'permissionsSource'>>(() => {
    if (!user) return { permissions: [], permissionsSource: null }
    const resolved = resolvePermissions(user.role, user.permissions)
    return {
      permissions: resolved.permissions,
      permissionsSource: resolved.source,
    }
  }, [user])

  const tenant = useMemo(() => (
    user?.tenantId ? { id: user.tenantId, name: user.tenantName } : null
  ), [user])

  const hasRole = useCallback<AuthContextValue['hasRole']>(
    (...roles) => Boolean(user && roles.includes(user.role)),
    [user],
  )

  const hasPermission = useCallback(
    (permission: string) => access.permissions.includes(permission),
    [access.permissions],
  )

  const value = useMemo<AuthContextValue>(() => ({
    user,
    tenant,
    role: user?.role ?? null,
    permissions: access.permissions,
    permissionsSource: access.permissionsSource,
    isAuthenticated: user !== null,
    isLoading,
    sessionUnavailable,
    sessionExpired,
    login,
    logout,
    refreshSession,
    hasRole,
    hasPermission,
  }), [
    access.permissions,
    access.permissionsSource,
    hasPermission,
    hasRole,
    isLoading,
    sessionUnavailable,
    sessionExpired,
    login,
    logout,
    refreshSession,
    tenant,
    user,
  ])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
