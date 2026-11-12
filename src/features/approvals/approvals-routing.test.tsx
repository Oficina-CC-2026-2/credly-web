import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../auth/auth-context-definition'
import type { BackendRole } from '../auth/types/auth'

let currentRole: BackendRole = 'admin'

function contextFor(role: BackendRole): AuthContextValue {
  const tenant = role === 'super_admin' ? null : { id: 'tenant-1', name: 'Empresa A' }
  return { user: { id: 'user-1', name: 'Pessoa', email: 'pessoa@empresa.com.br', role, tenantId: tenant?.id ?? null, tenantName: tenant?.name ?? null }, tenant, role, permissions: [], permissionsSource: 'demo-role-fallback', isAuthenticated: true, isLoading: false, login: vi.fn(), logout: vi.fn().mockResolvedValue(undefined), refreshSession: vi.fn(), hasRole: (...roles) => roles.includes(role), hasPermission: () => true }
}

vi.mock('../auth/AuthProvider', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <AuthContext.Provider value={contextFor(currentRole)}>{children}</AuthContext.Provider>,
}))

vi.mock('./services/approval-service', () => ({
  approvalService: {
    listTrips: vi.fn().mockResolvedValue([]),
    listTeamMembers: vi.fn().mockResolvedValue([]),
    getTripDetail: vi.fn(),
    approveTrip: vi.fn(),
    rejectTrip: vi.fn(),
  },
}))

const { App } = await import('../../App')

function renderAt(path: string, role: BackendRole) {
  currentRole = role
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

describe('S5-09 · painel de aprovação no app', () => {
  beforeEach(() => { currentRole = 'admin' })

  it('admin abre o painel em /app/admin/aprovacoes', async () => {
    renderAt('/app/admin/aprovacoes', 'admin')
    expect(await screen.findByRole('heading', { level: 1, name: 'Aprovação de viagens' })).toBeInTheDocument()
  })

  it('o menu da área do admin leva ao painel', async () => {
    renderAt('/app/admin/aprovacoes', 'admin')
    const link = await screen.findByRole('link', { name: 'Aprovações' })
    expect(link).toHaveAttribute('href', '/app/admin/aprovacoes')
  })

  it('a home do admin tem o atalho para o painel', async () => {
    renderAt('/app/admin', 'admin')
    expect(await screen.findByRole('link', { name: /Aprovação de viagens/ })).toHaveAttribute('href', '/app/admin/aprovacoes')
  })

  it.each(['colaborador', 'financeiro', 'super_admin'] as const)('%s não acessa o painel', async (role) => {
    renderAt('/app/admin/aprovacoes', role)
    expect(await screen.findByRole('heading', { level: 1, name: 'Acesso não permitido' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Aprovação de viagens' })).not.toBeInTheDocument()
  })
})
