import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApprovalDetail } from './ApprovalDetail'
import { approvalService } from './services/approval-service'
import type { TripReviewDto } from './types'

vi.mock('../auth/use-auth', () => ({ useAuth: () => ({ user: { id: 'admin', role: 'admin', name: 'Gestor' }, logout: vi.fn() }) }))

const trip: TripReviewDto = {
  id: 'trip-1', tenant_id: 'tenant-1', user_id: 'person-1', origin_city: 'Brasília', start_date: '2026-11-01', end_date: '2026-11-05', status: 'aguardando_aprovacao', total: '180.00',
  expenses: [{ id: 'expense-1', category_id: 'food', amount: '180.00', expense_date: '2026-11-02', status: 'registrada', policy_status: 'alerta', policy_reasons: ['Acima do limite diário.'], ocr_status: null, receipt: null }],
  totals_by_category: [{ category_id: 'food', category_name: 'Alimentação', total: '180.00', expense_count: 1 }],
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(approvalService, 'getTripReview').mockResolvedValue(trip)
})

describe('revisão da viagem pelo gestor', () => {
  it('rejeita com motivo, espera confirmação da API e atualiza a viagem', async () => {
    const reject = vi.spyOn(approvalService, 'rejectTrip').mockResolvedValue({
      id: 'trip-1', tenantId: 'tenant-1', userId: 'person-1', originCity: 'Brasília', startDate: '2026-11-01', endDate: '2026-11-05', status: 'rejeitada',
    })
    render(<MemoryRouter initialEntries={['/trip-1']}><Routes><Route path="/:tripId" element={<ApprovalDetail />} /></Routes></MemoryRouter>)
    await screen.findByRole('heading', { name: 'Brasília' })
    await userEvent.click(screen.getByRole('button', { name: 'Rejeitar viagem' }))
    expect(reject).not.toHaveBeenCalled()
    await userEvent.type(screen.getByRole('textbox', { name: 'Motivo da rejeição' }), 'Comprovante inválido')
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar rejeição' }))
    expect(await screen.findByText('Decisão registrada com sucesso.')).toBeInTheDocument()
    expect(reject).toHaveBeenCalledWith('trip-1', 'Comprovante inválido')
    expect(screen.getByText('Rejeitada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aprovar viagem' })).not.toBeInTheDocument()
  })

  it('rejeita uma despesa pelo serviço de despesas', async () => {
    const decideExpense = vi.spyOn(approvalService, 'decideExpense').mockResolvedValue({ status: 'rejeitada' })
    // Depois da decisão a tela recarrega a viagem (resumo de risco e liberação da aprovação).
    vi.mocked(approvalService.getTripReview).mockResolvedValueOnce(trip)
      .mockResolvedValue({ ...trip, expenses: [{ ...trip.expenses[0], status: 'rejeitada' }] })
    render(<MemoryRouter initialEntries={['/trip-1']}><Routes><Route path="/:tripId" element={<ApprovalDetail />} /></Routes></MemoryRouter>)
    await screen.findByRole('heading', { name: 'Brasília' })
    await userEvent.click(screen.getByRole('button', { name: 'Rejeitar despesa' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Motivo da rejeição' }), 'Fora da política')
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar rejeição' }))
    expect(await screen.findByText('Decisão registrada com sucesso.')).toBeInTheDocument()
    expect(decideExpense).toHaveBeenCalledWith('expense-1', 'reject', 'Fora da política')
    expect(await screen.findByText(/Despesa rejeitada/)).toBeInTheDocument()
    expect(approvalService.getTripReview).toHaveBeenCalledTimes(2)
  })

  it('mantém o estado quando a decisão falha e permite tentar novamente', async () => {
    vi.spyOn(approvalService, 'approveTrip').mockRejectedValue(new Error('Viagem já decidida. Atualize o painel.'))
    render(<MemoryRouter initialEntries={['/trip-1']}><Routes><Route path="/:tripId" element={<ApprovalDetail />} /></Routes></MemoryRouter>)
    await screen.findByRole('heading', { name: 'Brasília' })
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar viagem' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar aprovação' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Viagem já decidida')
    expect(screen.queryByText('Decisão registrada com sucesso.')).not.toBeInTheDocument()
    expect(screen.getByText('Aguardando')).toBeInTheDocument()
  })

  it('impede decisão na própria viagem', async () => {
    vi.mocked(approvalService.getTripReview).mockResolvedValue({ ...trip, user_id: 'admin' })
    render(<MemoryRouter initialEntries={['/trip-1']}><Routes><Route path="/:tripId" element={<ApprovalDetail />} /></Routes></MemoryRouter>)
    await screen.findByRole('heading', { name: 'Brasília' })
    expect(screen.queryByRole('button', { name: 'Aprovar viagem' })).not.toBeInTheDocument()
    expect(screen.getByText(/não pode aprovar ou rejeitar sua própria/)).toBeInTheDocument()
  })

  it('mostra o erro da API ao carregar a viagem e permite tentar de novo', async () => {
    vi.mocked(approvalService.getTripReview).mockRejectedValueOnce(new Error('API fora do ar'))
    render(<MemoryRouter initialEntries={['/trip-1']}><Routes><Route path="/:tripId" element={<ApprovalDetail />} /></Routes></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('API fora do ar')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByRole('heading', { name: 'Brasília' })).toBeInTheDocument()
  })
})
