import type { PropsWithChildren } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../use-auth'
import { canAccess, roleLoginPath } from '../role-routing'
import type { BackendRole } from '../types/auth'

export function ProtectedRoute({ children, roles }: PropsWithChildren<{ roles: BackendRole[] }>) {
  const { user } = useAuth()
  const location = useLocation()
  const loginPath = roleLoginPath(roles[0] ?? 'colaborador')
  if (!user) return <Navigate to={loginPath} replace state={{ from: location.pathname }} />
  if (!canAccess(user, roles)) return <Navigate to="/acesso-negado" replace />
  return children
}
