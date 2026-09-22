import type { PropsWithChildren } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../use-auth'
import { canAccess, roleLoginPath } from '../role-routing'
import { hasValidTenantInvariant } from '../access-control'
import type { BackendRole } from '../types/auth'

type ProtectedRouteProps = PropsWithChildren<{
  roles: readonly BackendRole[]
  permission?: string
}>

export function ProtectedRoute({ children, roles, permission }: ProtectedRouteProps) {
  const {
    user,
    isAuthenticated,
    isLoading,
    hasRole,
    hasPermission,
  } = useAuth()
  const location = useLocation()
  const loginPath = roleLoginPath(roles[0] ?? 'colaborador')

  if (isLoading) {
    return (
      <main className="simple-state" aria-busy="true">
        <p role="status">Validando sua sessão…</p>
      </main>
    )
  }

  if (!isAuthenticated || !user) {
    return <Navigate to={loginPath} replace state={{ from: location.pathname }} />
  }

  if (!hasValidTenantInvariant(user)) {
    return <Navigate to="/acesso-negado" replace state={{ reason: 'tenant-invariant' }} />
  }

  if (!hasRole(...roles) || !canAccess(user, roles)) {
    return <Navigate to="/acesso-negado" replace state={{ reason: 'role' }} />
  }

  if (permission && !hasPermission(permission)) {
    return <Navigate to="/acesso-negado" replace state={{ reason: 'permission' }} />
  }

  return children
}
