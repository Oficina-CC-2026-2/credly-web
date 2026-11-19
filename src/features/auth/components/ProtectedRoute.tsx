import { useState, type PropsWithChildren } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { useAuth } from '../use-auth'
import { canAccess, roleLoginPath, SESSION_EXPIRED_REASON } from '../role-routing'
import { hasValidTenantInvariant } from '../access-control'
import type { BackendRole } from '../types/auth'

type ProtectedRouteProps = PropsWithChildren<{
  roles: readonly BackendRole[]
  permission?: string
}>

// A sessão salva não pôde ser validada porque a rede ou a API falhou: nada foi apagado,
// então basta tentar de novo; só "Sair" descarta a sessão.
function SessionUnavailableState() {
  const { refreshSession, logout } = useAuth()
  const [retrying, setRetrying] = useState(false)

  async function retry() {
    setRetrying(true)
    try {
      await refreshSession()
    } catch {
      // continua sem conexão: o provedor mantém este estado
    } finally {
      setRetrying(false)
    }
  }

  return (
    <main className="simple-state">
      <h1>Sem conexão</h1>
      <p role="alert">
        Não foi possível validar sua sessão agora. Sua sessão continua salva neste navegador;
        verifique a conexão e tente novamente.
      </p>
      <div className="form-actions">
        <Button type="button" loading={retrying} onClick={() => void retry()}>Tentar novamente</Button>
        <Button type="button" variant="secondary" disabled={retrying} onClick={() => void logout()}>Sair</Button>
      </div>
    </main>
  )
}

export function ProtectedRoute({ children, roles, permission }: ProtectedRouteProps) {
  const {
    user,
    isAuthenticated,
    isLoading,
    sessionUnavailable,
    sessionExpired,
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

  if (sessionUnavailable && !user) return <SessionUnavailableState />

  if (!isAuthenticated || !user) {
    return (
      <Navigate
        to={loginPath}
        replace
        state={{ from: location.pathname, ...(sessionExpired ? { reason: SESSION_EXPIRED_REASON } : {}) }}
      />
    )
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
