import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ManagerDashboard } from './ManagerDashboard'
import { formatCurrency } from './format'
import { approvalService } from './services/approval-service'
import type { ManagerDashboardData } from './types'

const auth = vi.hoisted(() => ({ role: 'admin' }))
vi.mock('../auth/use-auth', () => ({ useAuth: () => ({ user: { id: 'u1', role: auth.role, name: 'Gestora' }, logout: vi.fn() }) }))

const data: ManagerDashboardData = {
  period: { start: '2026-06', end: '2026-11', timezone: 'America/Sao_Paulo' },
  currency: 'BRL', amount: '160.00', expense_count: 4,
  by_category: [
    { category_id: 'food', category_name: 'Alimentação', amount: '140.00', expense_count: 3 },
    { category_id: 'hotel', category_name: 'Hospedagem', amount: '20.00', expense_count: 1 },
  ],
  by_month: [{ month: '2026-10', amount: '100.00', expense_count: 1 }, { month: '2026-11', amount: '60.00', expense_count: 3 }],
  pending_approval: {
    count: 2, amount: '50.00',
    oldest: [
      { trip_id: 'trip-old', user_name: 'Ana Silva', origin_city: 'Recife', end_date: '2026-10-30', submitted_at: null, waiting_seconds: null, amount: '30.00' },
      { trip_id: 'trip-new', user_name: 'Bruno Dias', origin_city: 'Natal', end_date: '2026-11-03', submitted_at: '2026-11-04T10:00:00Z', waiting_seconds: 3 * 86400, amount: '20.00' },
    ],
  },
  approval_time: { average_seconds: 42000, decided_trips: 3, by_month: [] },
}
const text = (value: string) => value.replace(/\s/g, ' ')

beforeEach(() => {
  auth.role = 'admin'
  vi.spyOn(approvalService, 'getManagerDashboard').mockResolvedValue(data)
})
afterEach(() => vi.restoreAllMocks())

describe('dashboard do gestor (S6-06)', () => {
  it('mostra os indicadores agregados da API, inclusive o tempo médio', async () => {
    render(<MemoryRouter><ManagerDashboard /></MemoryRouter>)
    expect(await screen.findByText(text(formatCurrency('160.00')))).toBeInTheDocument()
    expect(screen.getByText('11,7 h')).toBeInTheDocument()
    expect(screen.getByText(/3 viagens decididas no período/)).toBeInTheDocument()
    expect(screen.getByText('Período: 06/2026 a 11/2026')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Gastos por categoria' })).toHaveTextContent('Alimentação')
    expect(screen.getByRole('table', { name: 'Gastos por mês' })).toHaveTextContent('11/2026')
    expect(approvalService.getManagerDashboard).toHaveBeenCalledWith('', '')
  })

  it('lista a fila mais antiga e leva o admin à revisão da viagem', async () => {
    render(<MemoryRouter><ManagerDashboard /></MemoryRouter>)
    const queue = await screen.findByRole('region', { name: 'Há mais tempo na fila' })
    const items = within(queue).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Ana Silva')
    expect(items[0]).toHaveTextContent('Envio sem data registrada')
    expect(items[1]).toHaveTextContent('Aguardando há 3 dias')
    expect(within(queue).getByRole('link', { name: 'Revisar viagem de Bruno Dias' })).toHaveAttribute('href', '/app/admin/aprovacoes/trip-new')
  })

  it('financeiro vê os indicadores sem os atalhos de aprovação', async () => {
    auth.role = 'financeiro'
    render(<MemoryRouter><ManagerDashboard /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Há mais tempo na fila' })
    expect(screen.queryByRole('link', { name: /Revisar viagem/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ir para aprovações →' })).not.toBeInTheDocument()
  })

  it('filtra por mês e bloqueia período invertido', async () => {
    render(<MemoryRouter><ManagerDashboard /></MemoryRouter>)
    await screen.findByText('11,7 h')
    const [start, end] = [screen.getByLabelText('Do mês'), screen.getByLabelText('Até o mês')]
    await userEvent.type(start, '2026-09')
    await userEvent.type(end, '2026-08')
    expect(screen.getByRole('alert')).toHaveTextContent('O mês final deve ser igual ou posterior ao inicial.')
    expect(screen.getByRole('button', { name: 'Atualizar dados' })).toBeDisabled()
    await userEvent.clear(end)
    await userEvent.type(end, '2026-10')
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar dados' }))
    expect(approvalService.getManagerDashboard).toHaveBeenLastCalledWith('2026-09', '2026-10')
  })

  it('mostra o erro da API e permite tentar de novo', async () => {
    vi.mocked(approvalService.getManagerDashboard).mockRejectedValueOnce(new Error('O mês inicial deve ser igual ou anterior ao final'))
    render(<MemoryRouter><ManagerDashboard /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('O mês inicial deve ser igual ou anterior ao final')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('11,7 h')).toBeInTheDocument()
  })

  it('mostra traço quando nenhuma viagem foi decidida no período', async () => {
    vi.mocked(approvalService.getManagerDashboard).mockResolvedValue({ ...data, approval_time: { average_seconds: null, decided_trips: 0, by_month: [] } })
    render(<MemoryRouter><ManagerDashboard /></MemoryRouter>)
    expect(await screen.findByText('Nenhuma viagem decidida no período.')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})
