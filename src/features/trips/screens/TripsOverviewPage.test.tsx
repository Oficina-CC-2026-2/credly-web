import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Trip } from '../../approvals/types'
import { ApiError } from '../../auth/services/auth-errors'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import type { PaymentService } from '../../payments/payment-service'
import type { PaymentStatus, TripPayment } from '../../payments/types'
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

function payment(tripId: string, paymentStatus: PaymentStatus): TripPayment {
  return {
    tripId, ownerId: 'u1', ownerName: 'Colaborador', originCity: 'Cidade', total: '100.00', approvedAt: null, approvedByName: null,
    paymentStatus, batchId: null, batchStatus: null, paidAt: null, paymentReference: null, paidByName: null, failureReason: null,
  }
}

function makePayments(index: ReadonlyMap<string, TripPayment> | Error): Pick<PaymentService, 'loadPaymentIndex'> {
  return { loadPaymentIndex: index instanceof Error ? vi.fn().mockRejectedValue(index) : vi.fn().mockResolvedValue(index) }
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
  describe('coluna Pagamento', () => {
    const decided = { decidedBy: { id: 'g1', name: 'Ana Gestora' }, decidedAt: '2026-10-25T10:00:00Z' }
    const trips = () => vi.fn().mockResolvedValue(pageOf([
      trip('a', decided),
      trip('b', decided),
      trip('c', { status: 'rejeitada', rejectionReason: 'Sem comprovante' }),
      trip('d', { status: 'aguardando_aprovacao' }),
      trip('e', decided),
    ]))

    it('mostra a situação de pagamento das viagens aprovadas e "—" nas demais', async () => {
      // 'e' está aprovada mas fora do índice (mais antiga que o limite dele).
      const index = new Map([['a', payment('a', 'paga')], ['b', payment('b', 'pendente')], ['c', payment('c', 'paga')]])
      renderWithAuth(<TripsOverviewPage service={makeService(trips())} payments={makePayments(index)} />, 'admin')

      const table = await screen.findByRole('table', { name: 'Viagens da empresa' })
      expect(await within(table).findByText('Paga')).toBeInTheDocument()
      expect(within(table).getByText('Pendente')).toBeInTheDocument()
      expect(within(table).getByRole('columnheader', { name: 'Pagamento' })).toBeInTheDocument()

      const rows = within(table).getAllByRole('row').slice(1)
      const paymentCell = (row: HTMLElement) => within(row).getAllByRole('cell')[3]
      expect(paymentCell(rows[0])).toHaveTextContent('Pagamento: Paga')
      expect(paymentCell(rows[1])).toHaveTextContent('Pagamento: Pendente')
      // Rejeitada, aguardando e aprovada fora do índice: sem selo, mesmo que o índice tenha a rejeitada.
      expect(paymentCell(rows[2])).toHaveTextContent('—')
      expect(paymentCell(rows[3])).toHaveTextContent('—')
      expect(paymentCell(rows[4])).toHaveTextContent('—')
      expect(screen.queryByText('Situação de pagamento indisponível')).not.toBeInTheDocument()
    })

    it('tolera a falha do índice: a tabela segue e aparece uma nota discreta', async () => {
      renderWithAuth(<TripsOverviewPage service={makeService(trips())} payments={makePayments(new ApiError('Tenant suspenso', 403))} />, 'financeiro')

      expect(await screen.findByText('Situação de pagamento indisponível')).toBeInTheDocument()
      expect(screen.getByText('Saída de Cidade a')).toBeInTheDocument()
      expect(screen.queryByText('Tenant suspenso')).not.toBeInTheDocument()
      expect(screen.queryByText(/^Pagamento:/)).not.toBeInTheDocument()
    })

    it('Atualizar recarrega as viagens e o índice de pagamento', async () => {
      const loadPaymentIndex = vi.fn()
        .mockRejectedValueOnce(new Error('rede'))
        .mockResolvedValue(new Map([['a', payment('a', 'em_lote')]]))
      const user = userEvent.setup()
      renderWithAuth(<TripsOverviewPage service={makeService(trips())} payments={{ loadPaymentIndex }} />, 'financeiro')

      await screen.findByText('Situação de pagamento indisponível')
      await user.click(screen.getByRole('button', { name: 'Atualizar' }))

      expect(await screen.findByText('Em lote')).toBeInTheDocument()
      expect(screen.queryByText('Situação de pagamento indisponível')).not.toBeInTheDocument()
      expect(loadPaymentIndex).toHaveBeenCalledTimes(2)
    })
  })
})
