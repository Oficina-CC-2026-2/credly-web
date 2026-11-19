import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../features/auth/auth-context-definition'
import type { AuthUser, BackendRole } from '../features/auth/types/auth'

// Contexto de autenticação falso para testar telas sem passar pelo login.
export function authValueFor(role: BackendRole = 'admin', overrides: Partial<AuthUser> = {}): AuthContextValue {
  const hasTenant = role !== 'super_admin'
  const user: AuthUser = {
    id: 'user-1',
    name: 'Pessoa Teste',
    email: 'pessoa@credly.test',
    role,
    tenantId: hasTenant ? 'tenant-1' : null,
    tenantName: hasTenant ? 'Empresa A' : null,
    ...overrides,
  }
  return {
    user,
    tenant: user.tenantId ? { id: user.tenantId, name: user.tenantName } : null,
    role,
    permissions: [],
    permissionsSource: 'demo-role-fallback',
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    refreshSession: vi.fn(),
    hasRole: (...roles) => roles.includes(role),
    hasPermission: () => true,
  }
}

export function renderWithAuth(
  ui: ReactNode,
  role: BackendRole = 'admin',
  { route = '/', user }: { route?: string; user?: Partial<AuthUser> } = {},
) {
  return render(
    <AuthContext.Provider value={authValueFor(role, user)}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </AuthContext.Provider>,
  )
}
