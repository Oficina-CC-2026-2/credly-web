import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { resolvePermissions } from './access-control'
import { AuthContext, type AuthContextValue } from './auth-context-definition'
import { ProtectedRoute } from './components/ProtectedRoute'
import { roleHomePath } from './role-routing'
import type { AuthUser, BackendRole } from './types/auth'

const defaultUser: AuthUser = {
  id: 'user-1',
  name: 'Pessoa',
  email: 'pessoa@empresa.com.br',
  role: 'admin',
  tenantId: 'tenant-1',
  tenantName: 'Empresa A',
}

function contextFor(
  user: AuthUser | null,
  options: { isLoading?: boolean; permissions?: string[] } = {},
): AuthContextValue {
  const resolved = user
    ? resolvePermissions(user.role, options.permissions ?? user.permissions)
    : null
  const permissions: string[] = resolved?.permissions ?? []

  return {
    user,
    tenant: user?.tenantId ? { id: user.tenantId, name: user.tenantName } : null,
    role: user?.role ?? null,
    permissions,
    permissionsSource: resolved?.source ?? null,
    isAuthenticated: user !== null,
    isLoading: options.isLoading ?? false,
    login: vi.fn().mockResolvedValue(user ?? defaultUser),
    logout: vi.fn().mockResolvedValue(undefined),
    refreshSession: vi.fn().mockResolvedValue(user),
    hasRole: (...roles: BackendRole[]) => Boolean(user && roles.includes(user.role)),
    hasPermission: (permission: string) => permissions.includes(permission),
  }
}

function renderGuard(
  value: AuthContextValue,
  options: { roles?: BackendRole[]; permission?: string } = {},
) {
  const roles = options.roles ?? ['admin']
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={['/protegida']}>
        <Routes>
          <Route path="/login/admin-financeiro" element={<h1>Login administrativo</h1>} />
          <Route path="/acesso-negado" element={<h1>Acesso negado</h1>} />
          <Route
            path="/protegida"
            element={(
              <ProtectedRoute roles={roles} permission={options.permission}>
                <h1>Conteúdo privado</h1>
              </ProtectedRoute>
            )}
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('proteção de rotas', () => {
  it('redireciona visitantes sem sessão para o login', () => {
    renderGuard(contextFor(null))
    expect(screen.getByRole('heading', { name: 'Login administrativo' })).toBeInTheDocument()
  })

  it('aguarda a restauração da sessão antes de redirecionar', () => {
    renderGuard(contextFor(null, { isLoading: true }))

    expect(screen.getByRole('status')).toHaveTextContent('Validando sua sessão')
    expect(screen.queryByRole('heading', { name: 'Login administrativo' })).not.toBeInTheDocument()
  })

  it('mostra o estado sem conexão, sem ir ao login, quando a sessão salva não pôde ser validada', async () => {
    const value = { ...contextFor(null), sessionUnavailable: true }
    renderGuard(value)

    expect(screen.getByRole('heading', { name: 'Sem conexão' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Login administrativo' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(value.refreshSession).toHaveBeenCalledTimes(1)
  })

  it('"Sair" no estado sem conexão descarta a sessão salva', async () => {
    const value = { ...contextFor(null), sessionUnavailable: true }
    renderGuard(value)

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(value.logout).toHaveBeenCalledTimes(1)
  })

  it('impede que uma role incompatível veja o conteúdo', () => {
    renderGuard(contextFor({ ...defaultUser, role: 'colaborador' }))
    expect(screen.getByRole('heading', { name: 'Acesso negado' })).toBeInTheDocument()
    expect(screen.queryByText('Conteúdo privado')).not.toBeInTheDocument()
  })

  it('bloqueia uma sessão que viola a invariante de tenant do papel', () => {
    renderGuard(contextFor({ ...defaultUser, tenantId: null, tenantName: null }))

    expect(screen.getByRole('heading', { name: 'Acesso negado' })).toBeInTheDocument()
  })

  it('exige a permissão opcional declarada pela rota', () => {
    renderGuard(
      contextFor(defaultUser, { permissions: ['api:users:view'] }),
      { permission: 'api:users:manage' },
    )

    expect(screen.getByRole('heading', { name: 'Acesso negado' })).toBeInTheDocument()
  })

  it('libera conteúdo quando papel, tenant e permissão são compatíveis', () => {
    renderGuard(
      contextFor(defaultUser, { permissions: ['api:users:manage'] }),
      { permission: 'api:users:manage' },
    )

    expect(screen.getByRole('heading', { name: 'Conteúdo privado' })).toBeInTheDocument()
  })
})

describe('matriz de acesso', () => {
  it('mantém uma rota canônica separada para cada papel real', () => {
    expect(roleHomePath('colaborador')).toBe('/app/colaborador')
    expect(roleHomePath('admin')).toBe('/app/admin')
    expect(roleHomePath('financeiro')).toBe('/app/financeiro')
    expect(roleHomePath('super_admin')).toBe('/app/super-admin')
  })

  it('marca claramente o fallback e respeita permissões futuras da API', () => {
    const fallback = resolvePermissions('financeiro')
    const api = resolvePermissions('financeiro', ['expenses:read'])

    expect(fallback.source).toBe('demo-role-fallback')
    expect(fallback.permissions.every((permission) => permission.startsWith('demo:'))).toBe(true)
    expect(api).toEqual({ permissions: ['expenses:read'], source: 'api' })
  })
})
