import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { periodDashboard, windowDashboard } from '../analytics/dashboard-fixtures'
import { ManagerDashboardPage } from '../analytics/screens/ManagerDashboardPage'
import { analyticsService } from '../analytics/services/analytics-service'
import { LoginScreen } from '../auth/screens/LoginScreen'
import { ApprovalBoardPage } from './screens/ApprovalBoardPage'
import type { ApprovalBoardService } from './services/approval-service'
import type { Trip } from './types'

vi.mock('../auth/use-auth', () => ({ useAuth: () => ({ user: { id: 'admin', role: 'admin', tenantId: 'tenant-1' }, logout: vi.fn(), login: vi.fn() }) }))
const trip: Trip = { id: 't1', tenantId: 'tenant-1', userId: 'person', originCity: 'Recife', startDate: '2026-11-01', endDate: '2026-11-02', status: 'aguardando_aprovacao' }
const boardService = {
  listTrips: vi.fn<ApprovalBoardService['listTrips']>(),
  listTeamMembers: vi.fn<ApprovalBoardService['listTeamMembers']>(),
  getTripDetail: vi.fn<ApprovalBoardService['getTripDetail']>(),
  approveTrip: vi.fn<ApprovalBoardService['approveTrip']>(),
  rejectTrip: vi.fn<ApprovalBoardService['rejectTrip']>(),
  readReceiptUrl: vi.fn<ApprovalBoardService['readReceiptUrl']>(),
} as unknown as ApprovalBoardService
beforeEach(() => {
  vi.mocked(boardService.listTrips).mockReset().mockResolvedValue([trip])
  vi.mocked(boardService.listTeamMembers).mockReset().mockResolvedValue([{ id: 'person', name: 'Pessoa Teste' }])
  vi.spyOn(analyticsService, 'getDashboard').mockResolvedValue(windowDashboard)
})
afterEach(() => vi.restoreAllMocks())

async function audit() {
  // jsdom não calcula layout/contraste. Cores são verificadas separadamente abaixo.
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
}

describe('S6-14 acessibilidade das telas principais', () => {
  it('login tem rótulos e pode começar a ser preenchido pelo teclado', async () => {
    render(<MemoryRouter><LoginScreen profile="adminFinance" /></MemoryRouter>)
    await userEvent.tab()
    expect(screen.getByLabelText('E-mail corporativo')).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByLabelText('Senha')).toHaveFocus()
    await audit()
  })
  it('Kanban expõe etapas e cartões para leitores de tela', async () => {
    render(<MemoryRouter><ApprovalBoardPage service={boardService} storage={null} /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Aguardando' })
    await audit()
  })
  it('dashboard expõe gráficos como tabelas acessíveis', async () => {
    render(<MemoryRouter><ManagerDashboardPage /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Há mais tempo na fila' })
    expect(screen.getByRole('table', { name: 'Previsão de gastos por categoria' })).toBeInTheDocument()
    await audit()
  })
  it('dashboard de um período fechado também passa na auditoria', async () => {
    vi.mocked(analyticsService.getDashboard).mockResolvedValue(periodDashboard)
    render(<MemoryRouter><ManagerDashboardPage /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Tempo de aprovação por mês' })
    await audit()
  })
  it('paleta de texto e estados tem contraste mínimo de 4,5:1', () => {
    function luminance(hex: string) {
      const channels = hex.match(/\w\w/g)!.map((value) => parseInt(value, 16) / 255).map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
    }
    for (const [foreground, background] of [['626a7a', 'ffffff'], ['394dce', 'ffffff'], ['536079', 'f1f3f8'], ['825000', 'fff4de'], ['a92a20', 'fff0ee'], ['15653f', 'edf8f1']]) {
      const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
      expect((values[0] + .05) / (values[1] + .05)).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('borda dos campos (--border-input) tem contraste mínimo de 3:1 com o fundo', () => {
    function luminance(hex: string) {
      const channels = hex.match(/\w\w/g)!.map((value) => parseInt(value, 16) / 255).map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
    }
    for (const [border, background] of [['868d98', 'ffffff'], ['868d98', 'f1f3f8']]) {
      const values = [luminance(border), luminance(background)].sort((a, b) => b - a)
      expect((values[0] + .05) / (values[1] + .05)).toBeGreaterThanOrEqual(3)
    }
  })
  it('cada tela informa o próprio título na aba do navegador', async () => {
    const { unmount } = render(<MemoryRouter><LoginScreen profile="adminFinance" /></MemoryRouter>)
    expect(document.title).toBe('Entrar como Admin/Financeiro | Credly')
    unmount()
    const board = render(<MemoryRouter><ApprovalBoardPage service={boardService} storage={null} /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Aguardando' })
    expect(document.title).toBe('Aprovação de viagens | Credly')
    board.unmount()
    render(<MemoryRouter><ManagerDashboardPage /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Há mais tempo na fila' })
    expect(document.title).toBe('Gastos do seu time | Credly')
  })
  it('ao sair da tela, o título volta ao anterior em vez de ficar com um nome errado', () => {
    document.title = 'Credly | Acesso'
    const { unmount } = render(<MemoryRouter><LoginScreen profile="adminFinance" /></MemoryRouter>)
    expect(document.title).toBe('Entrar como Admin/Financeiro | Credly')
    unmount()
    expect(document.title).toBe('Credly | Acesso')
  })
  it('telas internas têm atalho para o conteúdo, com cabeçalho e menu fora do main', async () => {
    render(<MemoryRouter><ApprovalBoardPage service={boardService} storage={null} /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Aguardando' })
    expect(screen.getByRole('link', { name: 'Pular para o conteúdo' })).toHaveAttribute('href', '#main-content')
    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('id', 'main-content')
    expect(within(main).queryByRole('navigation')).not.toBeInTheDocument()
    expect(within(main).getByRole('heading', { level: 1, name: 'Aprovação de viagens' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Credly, ir para a área inicial' })).toBeInTheDocument()
  })
  it('"Atualizar" do Kanban continua com o foco enquanto recarrega', async () => {
    render(<MemoryRouter><ApprovalBoardPage service={boardService} storage={null} /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Aguardando' })
    vi.mocked(boardService.listTrips).mockReturnValueOnce(new Promise(() => {}))
    const refresh = screen.getByRole('button', { name: 'Atualizar' })
    await userEvent.click(refresh)
    expect(refresh).toHaveAttribute('aria-disabled', 'true')
    expect(refresh).toHaveFocus()
    await userEvent.click(refresh)
    expect(boardService.listTrips).toHaveBeenCalledTimes(2)
  })
  it('"Atualizar dados" do dashboard continua com o foco enquanto recarrega', async () => {
    render(<MemoryRouter><ManagerDashboardPage /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Há mais tempo na fila' })
    vi.mocked(analyticsService.getDashboard).mockReturnValueOnce(new Promise(() => {}))
    const refresh = screen.getByRole('button', { name: 'Atualizar dados' })
    await userEvent.click(refresh)
    expect(refresh).toHaveAttribute('aria-disabled', 'true')
    expect(refresh).toHaveFocus()
    await userEvent.click(refresh)
    expect(analyticsService.getDashboard).toHaveBeenCalledTimes(2)
  })
})
