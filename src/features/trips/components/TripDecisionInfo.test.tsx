import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Trip } from '../../approvals/types'
import { ApiError } from '../../auth/services/auth-errors'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import { TripDecisionInfo } from './TripDecisionInfo'

function trip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 'trip-1', tenantId: 'tenant-1', userId: 'user-1', originCity: 'Brasília', startDate: '2026-10-20', endDate: '2026-10-24',
    status: 'rejeitada', rejectionReason: 'Sem comprovante da hospedagem',
    decidedAt: '2026-10-25T10:00:00Z', decidedBy: { id: 'g1', name: 'Ana Gestora' }, ...overrides,
  }
}

describe('TripDecisionInfo', () => {
  it('mostra o motivo da rejeição, quem decidiu e quando', () => {
    renderWithAuth(<TripDecisionInfo trip={trip()} />, 'admin', { user: { id: 'outro' } })

    expect(screen.getByText('Viagem rejeitada')).toBeInTheDocument()
    expect(screen.getByText(/Sem comprovante da hospedagem/)).toBeInTheDocument()
    // 10:00 UTC é 07:00 em Brasília: o instante aparece com data e hora no fuso de Brasília.
    expect(screen.getByText(/^Por Ana Gestora em 25\/10\/2026,? 07:00\.$/)).toBeInTheDocument()
  })

  // Regressão (revisão M4): uma decisão às 22:30 em Brasília aparecia com o dia seguinte (UTC).
  it('mostra o dia de Brasília para uma decisão à noite', () => {
    renderWithAuth(<TripDecisionInfo trip={trip({ decidedAt: '2026-11-20T01:30:00Z' })} />, 'admin', { user: { id: 'outro' } })

    expect(screen.getByText(/^Por Ana Gestora em 19\/11\/2026,? 22:30\.$/)).toBeInTheDocument()
    expect(screen.queryByText(/20\/11\/2026/)).not.toBeInTheDocument()
  })

  it('só oferece reabrir ao dono da viagem', () => {
    const { unmount } = renderWithAuth(<TripDecisionInfo trip={trip()} />, 'colaborador', { user: { id: 'user-1' } })
    expect(screen.getByRole('button', { name: 'Reabrir viagem' })).toBeInTheDocument()
    unmount()

    renderWithAuth(<TripDecisionInfo trip={trip()} />, 'admin', { user: { id: 'gestor-2' } })
    expect(screen.queryByRole('button', { name: 'Reabrir viagem' })).not.toBeInTheDocument()
  })

  it('reabre a viagem e entrega a viagem aberta a quem chamou', async () => {
    const reopened = trip({ status: 'aberta', endDate: null, decidedAt: null, decidedBy: null })
    const service = { reopenTrip: vi.fn().mockResolvedValue(reopened) }
    const onReopened = vi.fn()
    const user = userEvent.setup()
    renderWithAuth(<TripDecisionInfo trip={trip()} service={service} onReopened={onReopened} />, 'colaborador', { user: { id: 'user-1' } })

    await user.click(screen.getByRole('button', { name: 'Reabrir viagem' }))

    await waitFor(() => expect(service.reopenTrip).toHaveBeenCalledWith('trip-1'))
    expect(onReopened).toHaveBeenCalledWith(reopened)
  })

  it('mostra o erro do backend quando a reabertura falha', async () => {
    const service = { reopenTrip: vi.fn().mockRejectedValue(new ApiError('Apenas viagens rejeitadas podem ser reabertas', 409)) }
    const onReopened = vi.fn()
    const user = userEvent.setup()
    renderWithAuth(<TripDecisionInfo trip={trip()} service={service} onReopened={onReopened} />, 'colaborador', { user: { id: 'user-1' } })

    await user.click(screen.getByRole('button', { name: 'Reabrir viagem' }))

    expect(await screen.findByText('Apenas viagens rejeitadas podem ser reabertas')).toBeInTheDocument()
    expect(onReopened).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Reabrir viagem' })).toBeEnabled()
  })

  it('avisa que a rejeição foi sem motivo registrado em viagens antigas', () => {
    renderWithAuth(<TripDecisionInfo trip={trip({ rejectionReason: null, decidedBy: null, decidedAt: null })} />, 'admin', { user: { id: 'outro' } })

    expect(screen.getByText(/não informado/)).toBeInTheDocument()
    expect(screen.queryByText(/Por /)).not.toBeInTheDocument()
  })

  it('mostra a aprovação, o motivo anterior de uma viagem reaberta e o envio', () => {
    const { unmount } = renderWithAuth(<TripDecisionInfo trip={trip({ status: 'aprovada', rejectionReason: null })} />)
    expect(screen.getByText('Viagem aprovada')).toBeInTheDocument()
    expect(screen.getByText(/^Por Ana Gestora em 25\/10\/2026,? 07:00\.$/)).toBeInTheDocument()
    unmount()

    const second = renderWithAuth(<TripDecisionInfo trip={trip({ status: 'aberta' })} />)
    expect(screen.getByText('Viagem reaberta')).toBeInTheDocument()
    expect(screen.getByText(/Motivo da rejeição anterior:/)).toBeInTheDocument()
    second.unmount()

    renderWithAuth(<TripDecisionInfo trip={trip({ status: 'aguardando_aprovacao', rejectionReason: null, submittedAt: '2026-10-24T18:00:00Z' })} />)
    expect(screen.getByText(/^Enviada para aprovação em 24\/10\/2026,? 15:00\.$/)).toBeInTheDocument()
  })

  it('não mostra nada para viagem aberta sem histórico', () => {
    const { container } = renderWithAuth(<TripDecisionInfo trip={trip({ status: 'aberta', rejectionReason: null })} />)

    expect(container.querySelector('.trip-decision')).toBeNull()
  })
})
