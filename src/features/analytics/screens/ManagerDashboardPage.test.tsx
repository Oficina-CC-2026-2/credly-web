import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { formatCurrency } from '../../approvals/format'
import { ApiError, ApiUnavailableError } from '../../auth/services/auth-errors'
import { periodDashboard, recalculatedDashboard, windowDashboard } from '../dashboard-fixtures'
import type { AnalyticsService } from '../services/analytics-service'
import type { ManagerDashboardData } from '../types'
import { ManagerDashboardPage } from './ManagerDashboardPage'

const auth = vi.hoisted(() => ({ role: 'admin' }))
vi.mock('../../auth/use-auth', () => ({
  useAuth: () => ({
    user: { id: 'u1', role: auth.role, name: 'Gestora', tenantId: 'tenant-1' },
    tenant: { id: 'tenant-1', name: 'Empresa A' },
    logout: vi.fn(),
  }),
}))

const text = (value: string) => value.replace(/\s/g, ' ')
const money = (value: string) => text(formatCurrency(value))

function makeService(dashboard: ManagerDashboardData = windowDashboard) {
  return {
    getDashboard: vi.fn<AnalyticsService['getDashboard']>().mockResolvedValue(dashboard),
    recalculateForecasts: vi.fn<AnalyticsService['recalculateForecasts']>().mockResolvedValue(recalculatedDashboard),
  }
}

function renderPage(service: AnalyticsService) {
  return render(<MemoryRouter><ManagerDashboardPage service={service} /></MemoryRouter>)
}

// Cada cartão do topo é um <div> com rótulo, valor e nota.
const metric = (label: string) => screen.getByText(label).closest('div') as HTMLElement

async function choosePeriod(start: string, end: string) {
  await userEvent.type(screen.getByLabelText('Do mês'), start)
  await userEvent.type(screen.getByLabelText('Até o mês'), end)
}

beforeEach(() => { auth.role = 'admin' })

describe('dashboard do gestor, janela móvel (S6-06 + S6-13)', () => {
  it('mostra indicadores, gráficos, previsão e fila numa tela só', async () => {
    const service = makeService()
    renderPage(service)

    expect(await screen.findByText('Período: 10/2026 a 11/2026')).toBeInTheDocument()
    expect(service.getDashboard).toHaveBeenCalledWith({ from: '', to: '' }, 'tenant-1')
    expect(metric('Gastos no período')).toHaveTextContent(money('160.00'))
    expect(metric('Gastos no período')).toHaveTextContent('4 despesas · só viagens aprovadas')
    expect(metric('Aguardando aprovação')).toHaveTextContent(`2${money('50.00')} na fila atual`)
    expect(metric('Tempo médio de aprovação')).toHaveTextContent('11,7 h')
    expect(metric('Tempo médio de aprovação')).toHaveTextContent('3 viagens aprovadas')
    expect(metric('Previsão do próximo mês')).toHaveTextContent(money('120.00'))

    const categories = screen.getByRole('table', { name: 'Gastos por categoria' })
    expect(categories).toHaveTextContent('Alimentação')
    expect(categories).toHaveTextContent('87,5% do total · 3 despesas')
    expect(screen.getByRole('table', { name: 'Gastos por mês' })).toHaveTextContent('11/2026')
    const forecast = screen.getByRole('table', { name: 'Previsão de gastos por categoria' })
    expect(forecast).toHaveTextContent('Alimentação')
    expect(forecast).toHaveTextContent(money('23.33'))
    expect(forecast).toHaveTextContent(`12/2026: ${money('100.00')} · 01/2027: ${money('90.00')}`)
    expect(screen.getByText(/Média móvel ponderada sobre os últimos 6 meses · calculada em 05\/11\/2026/)).toBeInTheDocument()
  })

  it('a fila calcula a espera pela data de envio, que a janela móvel não informa', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-05T10:00:00Z'))
    try {
      renderPage(makeService())
      const queue = await screen.findByRole('region', { name: 'Há mais tempo na fila' })
      const items = within(queue).getAllByRole('listitem')
      expect(items[0]).toHaveTextContent('Ana Silva')
      expect(items[0]).toHaveTextContent('Recife · encerrada em 30/10/2026 · 2 despesas')
      expect(items[0]).toHaveTextContent('Aguardando há 5 dias')
      expect(items[1]).toHaveTextContent('Bruno Dias')
      expect(items[1]).toHaveTextContent('Aguardando há 24 h')
    } finally {
      vi.useRealTimers()
    }
  })

  it('admin vê os atalhos de aprovação', async () => {
    renderPage(makeService())
    const queue = await screen.findByRole('region', { name: 'Há mais tempo na fila' })

    expect(screen.getByRole('link', { name: 'Ir para aprovações →' })).toHaveAttribute('href', '/app/admin/aprovacoes')
    expect(within(queue).getByRole('link', { name: 'Revisar viagem de Bruno Dias' })).toHaveAttribute('href', '/app/admin/aprovacoes/trip-new')
  })

  it('admin vê o botão de recalcular a previsão', async () => {
    renderPage(makeService())
    await screen.findByText('Período: 10/2026 a 11/2026')

    expect(screen.getByRole('button', { name: 'Recalcular previsão' })).toBeInTheDocument()
  })

  it('financeiro vê os mesmos dados sem os atalhos de aprovação nem o recálculo da previsão', async () => {
    auth.role = 'financeiro'
    const service = makeService()
    renderPage(service)
    const queue = await screen.findByRole('region', { name: 'Há mais tempo na fila' })

    expect(within(queue).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('table', { name: 'Previsão de gastos por categoria' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Revisar viagem/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ir para aprovações →' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Recalcular previsão' })).not.toBeInTheDocument()
    expect(service.recalculateForecasts).not.toHaveBeenCalled()
  })

  it('filtra o gráfico por categoria sem nova chamada à API', async () => {
    const service = makeService()
    renderPage(service)
    const chart = await screen.findByRole('img', { name: /Gráfico de barras/ })
    expect(chart).toHaveTextContent(money('105.00'))

    await userEvent.selectOptions(screen.getByLabelText('Categoria do gráfico'), 'Hospedagem')

    expect(chart).toHaveTextContent(money('15.00'))
    expect(chart).not.toHaveTextContent(money('105.00'))
    expect(service.getDashboard).toHaveBeenCalledTimes(1)
  })

  it('fila maior que o limite mostra as mais antigas e o total de pendentes', async () => {
    const trips = Array.from({ length: 12 }, (_, index) => ({
      ...windowDashboard.pending_approval_trips[0],
      trip_id: `trip-${index}`,
      user_name: `Pessoa ${index}`,
      closed_at: `2026-10-${String(index + 1).padStart(2, '0')}T10:00:00Z`,
    }))
    renderPage(makeService({
      ...windowDashboard,
      pending_approval: null,
      pending_approval_count: 12,
      pending_approval_trips: trips,
    }))

    const queue = await screen.findByRole('region', { name: 'Há mais tempo na fila' })
    const items = within(queue).getAllByRole('listitem')
    expect(items).toHaveLength(10)
    expect(items[0]).toHaveTextContent('Pessoa 0')
    expect(within(queue).getByText('Mostrando as 10 mais antigas de 12.')).toBeInTheDocument()
  })

  it('sem previsão, explica o motivo em vez de um gráfico vazio', async () => {
    renderPage(makeService({ ...windowDashboard, forecast_by_category: [], forecasts: [] }))

    expect(await screen.findByText(/Ainda não há previsão/)).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Previsão de gastos por categoria' })).not.toBeInTheDocument()
    expect(screen.queryByText('Previsão do próximo mês')).not.toBeInTheDocument()
  })

  it('sem tempo médio nem viagens aprovadas, mostra traço', async () => {
    renderPage(makeService({
      ...windowDashboard,
      approval_time: { average_seconds: null, decided_trips: 0, by_month: [] },
      average_approval_time_hours: 0,
      approved_trips_count: 0,
    }))

    await screen.findByText('Período: 10/2026 a 11/2026')
    expect(metric('Tempo médio de aprovação')).toHaveTextContent('—')
    expect(metric('Tempo médio de aprovação')).toHaveTextContent('Nenhuma viagem aprovada.')
  })

  it('avisa quando os dados são de demonstração', async () => {
    renderPage(makeService({ ...windowDashboard, usingDemoFallback: true }))

    expect(await screen.findByLabelText('Modo de demonstração')).toHaveTextContent('Empresa A')
  })
})

describe('dashboard do gestor, período fechado (S6-06)', () => {
  it('pede from e to, mostra o tempo por mês e explica que a previsão não acompanha o período', async () => {
    const service = makeService()
    service.getDashboard.mockResolvedValueOnce(windowDashboard).mockResolvedValueOnce(periodDashboard)
    renderPage(service)
    await screen.findByText('Período: 10/2026 a 11/2026')

    await choosePeriod('2026-06', '2026-11')
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar dados' }))

    expect(await screen.findByText('Período: 06/2026 a 11/2026')).toBeInTheDocument()
    expect(service.getDashboard).toHaveBeenLastCalledWith({ from: '2026-06', to: '2026-11' }, 'tenant-1')
    expect(metric('Gastos no período')).toHaveTextContent('4 despesas · sem despesas ou viagens rejeitadas')
    expect(metric('Tempo médio de aprovação')).toHaveTextContent('11,7 h')
    expect(metric('Tempo médio de aprovação')).toHaveTextContent('3 viagens decididas no período')
    expect(screen.queryByText('Previsão do próximo mês')).not.toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Previsão de gastos por categoria' })).not.toBeInTheDocument()
    expect(screen.getByText(/A previsão usa os últimos 6 meses e não acompanha o período escolhido/)).toBeInTheDocument()

    const byMonth = screen.getByRole('region', { name: 'Tempo de aprovação por mês' })
    expect(within(byMonth).getAllByRole('row')).toHaveLength(3)
    expect(byMonth).toHaveTextContent('10/2026')
    expect(byMonth).toHaveTextContent('15 h')
    expect(byMonth).not.toHaveTextContent('06/2026')
  })

  it('a fila põe primeiro a viagem sem data de envio e usa a espera do servidor', async () => {
    renderPage(makeService(periodDashboard))
    const queue = await screen.findByRole('region', { name: 'Há mais tempo na fila' })
    const items = within(queue).getAllByRole('listitem')

    expect(items[0]).toHaveTextContent('Carla Souza')
    expect(items[0]).toHaveTextContent('Envio sem data registrada')
    expect(items[1]).toHaveTextContent('Aguardando há 3 dias')
    expect(items[2]).toHaveTextContent('Aguardando há 24 h')
  })

  it('"Voltar aos últimos 6 meses" refaz a consulta da janela e limpa os campos', async () => {
    const service = makeService(periodDashboard)
    renderPage(service)
    await screen.findByText('Período: 06/2026 a 11/2026')
    await choosePeriod('2026-06', '2026-11')
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar dados' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Voltar aos últimos 6 meses' }))

    expect(service.getDashboard).toHaveBeenLastCalledWith({ from: '', to: '' }, 'tenant-1')
    expect(screen.getByLabelText('Do mês')).toHaveValue('')
    expect(screen.getByLabelText('Até o mês')).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Voltar aos últimos 6 meses' })).not.toBeInTheDocument()
  })

  it('bloqueia período invertido', async () => {
    const service = makeService()
    renderPage(service)
    await screen.findByText('Período: 10/2026 a 11/2026')

    await choosePeriod('2026-09', '2026-08')

    expect(screen.getByRole('alert')).toHaveTextContent('O mês final deve ser igual ou posterior ao inicial.')
    expect(screen.getByRole('button', { name: 'Atualizar dados' })).toBeDisabled()
    expect(service.getDashboard).toHaveBeenCalledTimes(1)
  })
})

describe('dashboard do gestor, erros e recálculo', () => {
  it('mostra o erro do servidor sem dados fictícios e permite tentar de novo', async () => {
    const service = makeService()
    service.getDashboard.mockRejectedValueOnce(new ApiUnavailableError())
    renderPage(service)

    expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi possível conectar ao Credly/)
    expect(screen.queryByText('Gastos no período')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Modo de demonstração')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByText('Período: 10/2026 a 11/2026')).toBeInTheDocument()
    expect(service.getDashboard).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('mostra a recusa do servidor ao período (422) e tenta de novo com o mesmo período', async () => {
    const service = makeService()
    service.getDashboard.mockResolvedValueOnce(windowDashboard)
      .mockRejectedValueOnce(new ApiError('O intervalo máximo é de 24 meses', 422))
      .mockResolvedValueOnce(periodDashboard)
    renderPage(service)
    await screen.findByText('Período: 10/2026 a 11/2026')
    await choosePeriod('2024-01', '2026-11')
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar dados' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('O intervalo máximo é de 24 meses')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByText('Período: 06/2026 a 11/2026')).toBeInTheDocument()
    expect(service.getDashboard).toHaveBeenLastCalledWith({ from: '2024-01', to: '2026-11' }, 'tenant-1')
  })

  it('recalcula a previsão e atualiza a tela com a resposta do servidor', async () => {
    const service = makeService()
    renderPage(service)
    await screen.findByText('Período: 10/2026 a 11/2026')

    await userEvent.click(screen.getByRole('button', { name: 'Recalcular previsão' }))

    expect(await screen.findByText('Previsão por categoria recalculada com média móvel ponderada.')).toBeInTheDocument()
    expect(service.recalculateForecasts).toHaveBeenCalledWith('tenant-1')
    expect(metric('Previsão do próximo mês')).toHaveTextContent(money('135.00'))
    expect(metric('Gastos no período')).toHaveTextContent(money('160.00'))
    expect(service.getDashboard).toHaveBeenCalledTimes(1)
  })

  it('num período escolhido, recalcula e recarrega o período em vez de trocar pela janela', async () => {
    const service = makeService(periodDashboard)
    renderPage(service)
    await screen.findByText('Período: 06/2026 a 11/2026')
    await choosePeriod('2026-06', '2026-11')
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar dados' }))
    await screen.findByRole('button', { name: 'Voltar aos últimos 6 meses' })

    await userEvent.click(screen.getByRole('button', { name: 'Recalcular previsão' }))

    await screen.findByText('Previsão por categoria recalculada com média móvel ponderada.')
    expect(service.getDashboard).toHaveBeenCalledTimes(3)
    expect(service.getDashboard).toHaveBeenLastCalledWith({ from: '2026-06', to: '2026-11' }, 'tenant-1')
    expect(screen.getByText('Período: 06/2026 a 11/2026')).toBeInTheDocument()
  })

  it('falha no recálculo avisa o erro e mantém os dados na tela', async () => {
    const service = makeService()
    service.recalculateForecasts.mockRejectedValueOnce(new ApiError('Apenas admin recalcula a previsão', 403))
    renderPage(service)
    await screen.findByText('Período: 10/2026 a 11/2026')

    await userEvent.click(screen.getByRole('button', { name: 'Recalcular previsão' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Apenas admin recalcula a previsão')
    expect(metric('Gastos no período')).toHaveTextContent(money('160.00'))
    expect(screen.queryByText('Previsão por categoria recalculada com média móvel ponderada.')).not.toBeInTheDocument()
  })
})
