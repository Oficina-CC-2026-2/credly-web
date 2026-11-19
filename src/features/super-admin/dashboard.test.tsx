import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../auth/auth-context-definition'
import { ProtectedRoute } from '../auth/components/ProtectedRoute'
import { SuperAdminDashboardPage } from './SuperAdminDashboardPage'
import { ApiError, ApiUnavailableError, InvalidCredentialsError } from '../auth/services/auth-errors'
import { HttpDashboardService, type DashboardMetrics } from './dashboard-service'

const metrics: DashboardMetrics = {
  active_tenants: 2,
  failed_receipts: 3,
  trips_by_month: ['06', '07', '08', '09', '10', '11'].map((month) => ({ month: `2026-${month}`, count: 0 })),
  generated_at: '2026-11-13T12:00:00Z',
}

function show(service: { load: () => Promise<DashboardMetrics> }, role = 'super_admin') {
  const context = {
    user: { id: 'test', name: 'Pessoa', role, tenantId: role === 'super_admin' ? null : 'tenant' },
    role, isAuthenticated: true, isLoading: false, logout: vi.fn(),
    hasRole: (...roles: string[]) => roles.includes(role),
  } as unknown as AuthContextValue
  return render(
    <AuthContext.Provider value={context}>
      <MemoryRouter initialEntries={['/app/super-admin/dashboard']}>
        <Routes>
          <Route path="/app/super-admin/dashboard" element={
            <ProtectedRoute roles={['super_admin']}><SuperAdminDashboardPage service={service} /></ProtectedRoute>
          } />
          <Route path="/acesso-negado" element={<h1>Acesso negado</h1>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('Dashboard do Super Admin', () => {
  it('carrega dados reais do serviço e distingue zero no período', async () => {
    show({ load: vi.fn().mockResolvedValue(metrics) })
    expect(screen.getByRole('status')).toHaveTextContent('Carregando')
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(screen.getByText('Nenhuma viagem neste período.')).toBeInTheDocument()
    expect(screen.getByText('Tenants ativos')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(7)
  })

  it('permite tentar novamente após erro sem mostrar indicadores fictícios', async () => {
    const service = { load: vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(metrics) }
    show(service)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('Tenants ativos')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(service.load).toHaveBeenCalledTimes(2)
  })

  it.each([
    [new InvalidCredentialsError(), 'Sua sessão expirou', 'login'],
    [new ApiError('forbidden', 403), 'não tem permissão', 'denied'],
    [new ApiUnavailableError(), 'Confira sua conexão', 'retry'],
    [new ApiError('unavailable', 503), 'indisponíveis', 'retry'],
  ])('distingue falha de sessão, autorização e disponibilidade: %s', async (failure, message, action) => {
    show({ load: vi.fn().mockRejectedValue(failure) })
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    if (action === 'login') {
      expect(screen.getByRole('link', { name: 'Entrar novamente' })).toHaveAttribute('href', '/login/superadmin')
    }
    expect(Boolean(screen.queryByRole('button', { name: 'Tentar novamente' }))).toBe(action === 'retry')
  })

  it.each(['admin', 'colaborador', 'financeiro'])('bloqueia acesso direto de %s', async (role) => {
    const service = { load: vi.fn().mockResolvedValue(metrics) }
    show(service, role)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Acesso negado' })).toBeInTheDocument())
    expect(service.load).not.toHaveBeenCalled()
  })

  it('envia a requisição autenticada no contrato da API', async () => {
    const request = vi.fn().mockResolvedValue(metrics)
    expect(await new HttpDashboardService({ request }).load()).toEqual(metrics)
    expect(request).toHaveBeenCalledWith('/super-admin/dashboard', { authenticated: true })
  })

  it.each([null, { ...metrics, active_tenants: -1 }, { ...metrics, trips_by_month: [] }])(
    'rejeita resposta inválida',
    async (data) => {
      const request = vi.fn().mockResolvedValue(data)
      await expect(new HttpDashboardService({ request }).load()).rejects.toThrow('métricas')
    },
  )
})
