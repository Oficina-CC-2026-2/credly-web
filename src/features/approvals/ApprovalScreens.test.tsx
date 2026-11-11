import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApprovalBoard } from './ApprovalBoard'
import { ApprovalDetail } from './ApprovalDetail'
import { ManagerDashboard } from './ManagerDashboard'
import { approvalService, money, type TripDetail } from './service'

vi.mock('../auth/use-auth', () => ({ useAuth: () => ({ user: { id: 'admin', role: 'admin', name: 'Gestor' }, logout: vi.fn() }) }))

const trip: TripDetail = {
  id: 'trip-1', user_id: 'person-1', origin_city: 'Brasília', start_date: '2026-11-01', end_date: '2026-11-05', status: 'aguardando_aprovacao', total: '180.00',
  expenses: [{ id: 'expense-1', category_id: 'food', amount: '180.00', expense_date: '2026-11-02', status: 'registrada', policy_status: 'alerta', policy_reasons: ['Acima do limite diário.'], ocr_status: null, receipt: null }],
  totals_by_category: [{ category_id: 'food', category_name: 'Alimentação', total: '180.00', expense_count: 1 }],
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(approvalService, 'list').mockResolvedValue([trip])
  vi.spyOn(approvalService, 'details').mockResolvedValue([trip])
  vi.spyOn(approvalService, 'people').mockResolvedValue([{ id: 'person-1', name: 'Ana Silva' }])
  vi.spyOn(approvalService, 'detail').mockResolvedValue(trip)
})

describe('painel do gestor', () => {
  it('organiza viagens por etapa e filtra pelo colaborador', async () => {
    render(<MemoryRouter><ApprovalBoard /></MemoryRouter>)
    const waiting = await screen.findByRole('region', { name: 'Aguardando' })
    expect(within(waiting).getByText('Ana Silva')).toBeInTheDocument()
    expect(within(waiting).getByText('1 com alerta')).toBeInTheDocument()
    expect(within(waiting).getByText(money('180.00').replace(/\s/g, ' '))).toBeInTheDocument()
    await userEvent.type(screen.getByRole('searchbox'), 'Outra pessoa')
    expect(screen.queryByRole('link', { name: 'Brasília' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Em análise' })).toBeInTheDocument()
  })

  it('rejeita com motivo, espera confirmação da API e atualiza a viagem', async () => {
    const decide = vi.spyOn(approvalService, 'decide').mockResolvedValue({ ...trip, status: 'rejeitada' })
    render(<MemoryRouter initialEntries={['/trip-1']}><Routes><Route path="/:tripId" element={<ApprovalDetail />} /></Routes></MemoryRouter>)
    await screen.findByRole('heading', { name: 'Brasília' })
    await userEvent.click(screen.getByRole('button', { name: 'Rejeitar viagem' }))
    expect(decide).not.toHaveBeenCalled()
    await userEvent.type(screen.getByRole('textbox', { name: 'Motivo da rejeição' }), 'Comprovante inválido')
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar rejeição' }))
    expect(await screen.findByText('Decisão registrada com sucesso.')).toBeInTheDocument()
    expect(decide).toHaveBeenCalledWith('trips', 'trip-1', 'reject', 'Comprovante inválido')
    expect(screen.getByText('Rejeitada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aprovar viagem' })).not.toBeInTheDocument()
  })

  it('mantém o estado quando a decisão falha e permite tentar novamente', async () => {
    vi.spyOn(approvalService, 'decide').mockRejectedValue(new Error('Viagem já decidida. Atualize o painel.'))
    render(<MemoryRouter initialEntries={['/trip-1']}><Routes><Route path="/:tripId" element={<ApprovalDetail />} /></Routes></MemoryRouter>)
    await screen.findByRole('heading', { name: 'Brasília' })
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar viagem' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar aprovação' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Viagem já decidida')
    expect(screen.queryByText('Decisão registrada com sucesso.')).not.toBeInTheDocument()
    expect(screen.getByText('Aguardando')).toBeInTheDocument()
  })

  it('impede decisão na própria viagem', async () => {
    vi.mocked(approvalService.detail).mockResolvedValue({ ...trip, user_id: 'admin' })
    render(<MemoryRouter initialEntries={['/trip-1']}><Routes><Route path="/:tripId" element={<ApprovalDetail />} /></Routes></MemoryRouter>)
    await screen.findByRole('heading', { name: 'Brasília' })
    expect(screen.queryByRole('button', { name: 'Aprovar viagem' })).not.toBeInTheDocument()
    expect(screen.getByText(/não pode aprovar ou rejeitar sua própria/)).toBeInTheDocument()
  })

  it('consolida categorias e meses com tabela acessível e sem inventar tempo médio', async () => {
    render(<MemoryRouter><ManagerDashboard /></MemoryRouter>)
    expect(await screen.findByRole('table', { name: 'Gastos por categoria' })).toHaveTextContent('Alimentação')
    expect(screen.getByRole('table', { name: 'Gastos por mês' })).toHaveTextContent('11/2026')
    expect(screen.getByText(/Disponível quando o serviço informar/)).toBeInTheDocument()
  })
})
