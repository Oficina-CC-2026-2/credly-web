import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../auth/auth-context-definition'
import type { BackendRole } from '../auth/types/auth'
import { windowDashboard } from './dashboard-fixtures'

let currentRole: BackendRole = 'admin'

function contextFor(role: BackendRole): AuthContextValue {
  const tenant = role === 'super_admin' ? null : { id: 'tenant-1', name: 'Empresa A' }
  return { user: { id: 'user-1', name: 'Pessoa', email: 'pessoa@empresa.com.br', role, tenantId: tenant?.id ?? null, tenantName: tenant?.name ?? null }, tenant, role, permissions: [], permissionsSource: 'demo-role-fallback', isAuthenticated: true, isLoading: false, login: vi.fn(), logout: vi.fn().mockResolvedValue(undefined), refreshSession: vi.fn(), hasRole: (...roles) => roles.includes(role), hasPermission: () => true }
}

vi.mock('../auth/AuthProvider', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <AuthContext.Provider value={contextFor(currentRole)}>{children}</AuthContext.Provider>,
}))

vi.mock('./services/analytics-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./services/analytics-service')>()),
  analyticsService: {
    getDashboard: vi.fn().mockResolvedValue(windowDashboard),
    recalculateForecasts: vi.fn(),
  },
}))

const { App } = await import('../../App')

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function renderAt(path: string, role: BackendRole) {
  currentRole = role
  return render(<MemoryRouter initialEntries={[path]}><App /><Where /></MemoryRouter>)
}

const dashboardHeading = () => screen.findByRole('heading', { level: 1, name: 'Gastos do seu time' })

describe('dashboard do gestor nas rotas do app', () => {
  beforeEach(() => { currentRole = 'admin' })

  it('admin abre o dashboard em /app/admin/dashboard', async () => {
    renderAt('/app/admin/dashboard', 'admin')

    expect(await dashboardHeading()).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Ir para aprovações →' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recalcular previsão' })).toBeInTheDocument()
  })

  it('o endereço antigo dos indicadores continua valendo e leva ao dashboard', async () => {
    renderAt('/app/admin/dashboard/indicadores', 'admin')

    expect(await dashboardHeading()).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/app\/admin\/dashboard$/)
  })

  it.each(['/app/financeiro/dashboard', '/app/admin/dashboard', '/app/admin/dashboard/indicadores'])(
    'financeiro abre %s e vê o dashboard sem os atalhos de aprovação nem o recálculo',
    async (path) => {
      renderAt(path, 'financeiro')

      expect(await dashboardHeading()).toBeInTheDocument()
      await screen.findByRole('region', { name: 'Há mais tempo na fila' })
      expect(screen.queryByRole('link', { name: 'Ir para aprovações →' })).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /Revisar viagem/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Recalcular previsão' })).not.toBeInTheDocument()
    },
  )

  it.each([
    ['colaborador', '/app/admin/dashboard'],
    ['colaborador', '/app/admin/dashboard/indicadores'],
    ['super_admin', '/app/admin/dashboard'],
    ['super_admin', '/app/financeiro/dashboard'],
  ] as const)('%s não acessa %s', async (role, path) => {
    renderAt(path, role)

    expect(await screen.findByRole('heading', { level: 1, name: 'Acesso não permitido' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Gastos do seu time' })).not.toBeInTheDocument()
  })
})
