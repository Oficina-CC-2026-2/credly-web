import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ApiUnavailableError } from '../../auth/services/auth-errors'
import type { AnalyticsService } from '../services/analytics-service'
import type { ManagerDashboardData } from '../types'
import { ManagerDashboardPage } from './ManagerDashboardPage'

vi.mock('../../auth/use-auth', () => ({
  useAuth: () => ({
    user: { id: 'u1', role: 'admin', name: 'Gestora', tenantId: 'tenant-1' },
    tenant: { id: 'tenant-1', name: 'Empresa A' },
    logout: vi.fn(),
  }),
}))

const data: ManagerDashboardData = {
  tenant_id: 'tenant-1',
  total_spent: '1500.00',
  spending_by_category: [],
  spending_by_month: [],
  pending_approval_count: 0,
  pending_approval_trips: [],
  average_approval_time_hours: 8,
  approved_trips_count: 2,
  forecast_by_category: [],
}

function renderPage(service: AnalyticsService) {
  return render(<MemoryRouter><ManagerDashboardPage service={service} /></MemoryRouter>)
}

describe('dashboard do gestor (analytics)', () => {
  it('mostra os indicadores quando a API responde', async () => {
    const service = { getDashboard: vi.fn().mockResolvedValue(data), recalculateForecasts: vi.fn() }
    renderPage(service)

    expect(await screen.findByTestId('kpi-total-spent')).toHaveTextContent('1.500,00')
    expect(service.getDashboard).toHaveBeenCalledWith('tenant-1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('mostra o erro da API sem dados fictícios e permite tentar novamente', async () => {
    const service = {
      getDashboard: vi.fn().mockRejectedValueOnce(new ApiUnavailableError()).mockResolvedValue(data),
      recalculateForecasts: vi.fn(),
    }
    renderPage(service)

    expect(await screen.findByText(/Não foi possível conectar ao Credly/)).toBeInTheDocument()
    expect(screen.queryByTestId('kpi-total-spent')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Modo de demonstração S6-05')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByTestId('kpi-total-spent')).toHaveTextContent('1.500,00')
    expect(service.getDashboard).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/Não foi possível conectar ao Credly/)).not.toBeInTheDocument()
  })
})
