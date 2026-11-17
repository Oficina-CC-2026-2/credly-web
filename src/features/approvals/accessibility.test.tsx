import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginScreen } from '../auth/screens/LoginScreen'
import { ApprovalBoard } from './ApprovalBoard'
import { ManagerDashboard } from './ManagerDashboard'
import { approvalService, type TripDetail } from './service'

vi.mock('../auth/use-auth', () => ({ useAuth: () => ({ user: { id: 'admin', role: 'admin' }, logout: vi.fn(), login: vi.fn() }) }))
const trip: TripDetail = { id: 't1', user_id: 'person', origin_city: 'Recife', start_date: '2026-11-01', end_date: '2026-11-02', status: 'aguardando_aprovacao', expenses: [], totals_by_category: [], total: '0.00' }
beforeEach(() => {
  vi.spyOn(approvalService, 'list').mockResolvedValue([trip])
  vi.spyOn(approvalService, 'details').mockResolvedValue([trip])
  vi.spyOn(approvalService, 'people').mockResolvedValue([{ id: 'person', name: 'Pessoa Teste' }])
  vi.spyOn(approvalService, 'dashboard').mockResolvedValue({
    period: { start: '2026-06', end: '2026-11', timezone: 'America/Sao_Paulo' }, currency: 'BRL', amount: '0.00', expense_count: 0,
    by_category: [], by_month: [{ month: '2026-11', amount: '0.00', expense_count: 0 }],
    pending_approval: { count: 1, amount: '0.00', oldest: [{ trip_id: 't1', user_name: 'Pessoa Teste', origin_city: 'Recife', end_date: '2026-11-02', submitted_at: '2026-11-03T10:00:00Z', waiting_seconds: 7200, amount: '0.00' }] },
    approval_time: { average_seconds: null, decided_trips: 0, by_month: [] },
  })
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
    render(<MemoryRouter><ApprovalBoard /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Aguardando' })
    await audit()
  })
  it('dashboard expõe gráficos como tabelas acessíveis', async () => {
    render(<MemoryRouter><ManagerDashboard /></MemoryRouter>)
    await screen.findByText('0 despesas · sem despesas ou viagens rejeitadas')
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
})
