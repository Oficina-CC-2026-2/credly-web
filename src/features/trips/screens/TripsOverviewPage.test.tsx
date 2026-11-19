import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Trip } from '../../approvals/types'
import { ApiError } from '../../auth/services/auth-errors'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import type { TripPage, TripService } from '../services/trip-service'
import { TripsOverviewPage } from './TripsOverviewPage'

function trip(id: string, overrides: Partial<Trip> = {}): Trip {
  return { id, tenantId: 'tenant-1', userId: 'u1', originCity: `Cidade ${id}`, startDate: '2026-10-20', endDate: '2026-10-24', status: 'aprovada', ...overrides }
}

function pageOf(items: Trip[], overrides: Partial<TripPage> = {}): TripPage {
  return { items, page: 1, pageSize: 20, total: items.length, ...overrides }
}

function makeService(listTrips = vi.fn().mockResolvedValue(pageOf([
  trip('a', { decidedBy: { id: 'g1', name: 'Ana Gestora' }, decidedAt: '2026-10-25T10:00:00Z' }),
  trip('b', { status: 'rejeitada', rejectionReason: 'Sem comprovante', decidedBy: { id: 'g1', name: 'Ana Gestora' }, decidedAt: '2026-10-26T10:00:00Z' }),
]))): Pick<TripService, 'listTrips'> {
  return { listTrips }
}

describe('/app/financeiro/viagens', () => {
  it('lista as viagens do tenant com status, decisor e motivo da rejeição', async () => {
    renderWithAuth(<TripsOverviewPage service={makeService()} />, 'financeiro')

    expect(await screen.findByText('Saída de Cidade a')).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Viagens da empresa' })
    expect(within(table).getByText('Aprovada')).toBeInTheDocument()
    expect(within(table).getByText('Rejeitada')).toBeInTheDocument()
    expect(screen.getByText(/^Ana Gestora em 25\/10\/2026,? 07:00$/)).toBeInTheDocument()
    expect(screen.getByText('Motivo: Sem comprovante')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Aprovar|Rejeitar/ })).not.toBeInTheDocument()
  })

  it('aplica os filtros de status e período e volta para a primeira página', async () => {
    const listTrips = vi.fn().mockResolvedValue(pageOf([trip('a')]))
    const user = userEvent.setup()
    renderWithAuth(<TripsOverviewPage service={makeService(listTrips)} />, 'financeiro')

    await screen.findByText('Saída de Cidade a')
    await user.selectOptions(screen.getByLabelText('Status'), 'rejeitada')
    await user.type(screen.getByLabelText('Início a partir de'), '2026-10-01')
    await user.type(screen.getByLabelText('Início até'), '2026-10-31')
    await user.click(screen.getByRole('button', { name: 'Filtrar' }))

    await waitFor(() => expect(listTrips).toHaveBeenLastCalledWith({ page: 1, pageSize: 20, status: 'rejeitada', from: '2026-10-01', to: '2026-10-31' }))

    await user.click(screen.getByRole('button', { name: 'Limpar' }))
    await waitFor(() => expect(listTrips).toHaveBeenLastCalledWith({ page: 1, pageSize: 20 }))
  })

  it('recusa período invertido sem consultar a API', async () => {
    const listTrips = vi.fn().mockResolvedValue(pageOf([trip('a')]))
    const user = userEvent.setup()
    renderWithAuth(<TripsOverviewPage service={makeService(listTrips)} />, 'financeiro')

    await screen.findByText('Saída de Cidade a')
    await user.type(screen.getByLabelText('Início a partir de'), '2026-11-01')
    await user.type(screen.getByLabelText('Início até'), '2026-10-01')
    await user.click(screen.getByRole('button', { name: 'Filtrar' }))

    expect(screen.getByText('A data inicial não pode ser depois da final.')).toBeInTheDocument()
    expect(listTrips).toHaveBeenCalledTimes(1)
  })

  it('mostra o erro da API e o estado vazio', async () => {
    const { unmount } = renderWithAuth(
      <TripsOverviewPage service={makeService(vi.fn().mockRejectedValue(new ApiError('Tenant suspenso', 403)))} />,
      'financeiro',
    )
    expect(await screen.findByText('Tenant suspenso')).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma viagem encontrada')).not.toBeInTheDocument()
    unmount()

    renderWithAuth(<TripsOverviewPage service={makeService(vi.fn().mockResolvedValue(pageOf([])))} />, 'financeiro')
    expect(await screen.findByText('Nenhuma viagem encontrada')).toBeInTheDocument()
  })

  it('pagina com a janela de 20 itens', async () => {
    const listTrips = vi.fn().mockResolvedValue(pageOf([trip('a')], { total: 45 }))
    const user = userEvent.setup()
    renderWithAuth(<TripsOverviewPage service={makeService(listTrips)} />, 'financeiro')

    await screen.findByText('Página 1 de 3')
    await user.click(screen.getByRole('button', { name: 'Próxima' }))

    await waitFor(() => expect(listTrips).toHaveBeenLastCalledWith({ page: 2, pageSize: 20 }))
  })
})
