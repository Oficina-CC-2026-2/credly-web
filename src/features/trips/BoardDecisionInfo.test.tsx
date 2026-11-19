import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApprovalBoardPage } from '../approvals/screens/ApprovalBoardPage'
import type { ApprovalBoardService } from '../approvals/services/approval-service'
import type { Trip } from '../approvals/types'
import { renderWithAuth } from '../../test-support/render-with-auth'

const rejected: Trip = {
  id: 'trip-rej', tenantId: 'tenant-1', userId: 'user-1', originCity: 'Recife', startDate: '2026-10-20', endDate: '2026-10-24',
  status: 'rejeitada', rejectionReason: 'Falta a nota do almoço', decidedAt: '2026-10-25T10:00:00Z', decidedBy: { id: 'g1', name: 'Ana Gestora' },
}

function makeService(): ApprovalBoardService {
  return {
    listTrips: vi.fn().mockResolvedValue([rejected]),
    getTripDetail: vi.fn().mockResolvedValue({ trip: rejected, total: '100.00', expenses: [] }),
    listTeamMembers: vi.fn().mockResolvedValue([{ id: 'user-1', name: 'Pessoa Teste' }]),
    approveTrip: vi.fn(),
    rejectTrip: vi.fn(),
    readReceiptUrl: vi.fn(),
  }
}

const memoryStorage = { getItem: () => null, setItem: () => undefined }

describe('Kanban de aprovação: decisão da viagem', () => {
  it('mostra o motivo da rejeição, quem decidiu e a ação de reabrir ao dono', async () => {
    const user = userEvent.setup()
    renderWithAuth(<ApprovalBoardPage service={makeService()} storage={memoryStorage} />, 'admin', { user: { id: 'user-1' } })

    await user.click(await screen.findByRole('button', { name: /Saída de Recife/ }))

    const dialog = await screen.findByRole('dialog')
    const decision = await within(dialog).findByRole('region', { name: 'Decisão da viagem' })
    expect(within(decision).getByText(/Falta a nota do almoço/)).toBeInTheDocument()
    expect(within(decision).getByText(/^Por Ana Gestora em 25\/10\/2026,? 07:00\.$/)).toBeInTheDocument()
    expect(within(decision).getByRole('button', { name: 'Reabrir viagem' })).toBeInTheDocument()
  })

  it('não oferece reabrir a quem não é o dono da viagem', async () => {
    const user = userEvent.setup()
    renderWithAuth(<ApprovalBoardPage service={makeService()} storage={memoryStorage} />, 'admin', { user: { id: 'gestor-2' } })

    await user.click(await screen.findByRole('button', { name: /Saída de Recife/ }))

    const decision = await screen.findByRole('region', { name: 'Decisão da viagem' })
    expect(within(decision).getByText(/Falta a nota do almoço/)).toBeInTheDocument()
    expect(within(decision).queryByRole('button', { name: 'Reabrir viagem' })).not.toBeInTheDocument()
  })
})
