import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from './auth/auth-context-definition'
import { authValueFor, renderWithAuth } from '../test-support/render-with-auth'
import { NotificationsPage } from './notifications/screens/NotificationsPage'
import type { NotificationService } from './notifications/services/notification-service'
import type { AppNotification } from './notifications/types'
import { EffectivePolicyCard } from './policies/admin/EffectivePolicyCard'
import { PolicyAuditList } from './policies/admin/PolicyAuditList'
import type { PolicyAdminService } from './policies/admin/policy-admin-service'
import type { AuditEntry } from './policies/admin/types'
import { PolicySimulatorPage } from './policies/screens/PolicySimulatorPage'
import type { PolicyService } from './policies/services/policy-service'
import type { PolicySimulationService } from './policies/simulation/policy-simulation-service'
import { SuperAdminDashboardPage } from './super-admin/SuperAdminDashboardPage'
import type { DashboardMetrics } from './super-admin/dashboard-service'
import type { CategoryService } from './onboarding/categories/category-service'

// Regressão do item "fuso horário inconsistente no painel" da avaliação técnica. As telas
// formatavam instantes e "hoje" cada uma de um jeito (UTC, fuso do navegador, new Date(texto)).
// Agora tudo sai de src/lib/datetime.ts, em America/Sao_Paulo. O vite.config.ts roda este arquivo
// com TZ=UTC, Pacific/Kiritimati (UTC+14) e Pacific/Pago_Pago (UTC-11) além do fuso da máquina:
// uma tela que volte a ler o fuso do navegador falha em pelo menos um.

afterEach(() => {
  vi.useRealTimers()
})

// 01:30Z é 22:30 do dia 19 em Brasília, mas já é dia 20 em UTC e no fuso UTC+14.
const NIGHT_IN_BRASILIA = '2026-11-20T01:30:00Z'
// 03:30Z é 00:30 do dia 20 em Brasília, mas ainda é dia 19 no fuso UTC-11.
const MORNING_IN_BRASILIA = '2026-11-20T03:30:00Z'

describe('Dashboard do Super Admin', () => {
  const metrics = (generatedAt: string): DashboardMetrics => ({
    active_tenants: 2,
    failed_receipts: 0,
    trips_by_month: ['2026-10', '2026-11'].map((month) => ({ month, count: 1 })),
    generated_at: generatedAt,
  })

  async function showGeneratedAt(generatedAt: string) {
    const service = { load: vi.fn().mockResolvedValue(metrics(generatedAt)) }
    render(
      <AuthContext.Provider value={authValueFor('super_admin')}>
        <MemoryRouter><SuperAdminDashboardPage service={service} /></MemoryRouter>
      </AuthContext.Provider>,
    )
    await screen.findByRole('table')
  }

  it('mostra a hora da atualização em Brasília, não a do navegador', async () => {
    await showGeneratedAt('2026-11-13T12:00:00Z')

    expect(screen.getByText(/^Atualizado em 13\/11\/2026,? 09:00\.$/)).toBeInTheDocument()
  })

  it('mostra o dia anterior quando em UTC já virou a meia-noite', async () => {
    await showGeneratedAt(NIGHT_IN_BRASILIA)

    expect(screen.getByText(/^Atualizado em 19\/11\/2026,? 22:30\.$/)).toBeInTheDocument()
  })

  it('mostra as competências como MM/AAAA', async () => {
    await showGeneratedAt('2026-11-13T12:00:00Z')

    expect(screen.getByRole('rowheader', { name: '10/2026' })).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: '11/2026' })).toBeInTheDocument()
  })
})

describe('Notificações', () => {
  function notification(createdAt: string): AppNotification {
    return { id: 'n1', kind: 'viagem_enviada', title: 'Aviso', body: 'Corpo', data: {}, read: true, createdAt }
  }

  async function showCreatedAt(createdAt: string) {
    const service: NotificationService = {
      list: vi.fn().mockResolvedValue({ items: [notification(createdAt)], page: 1, pageSize: 20, total: 1, unreadCount: 0 }),
      markRead: vi.fn(),
      markAllRead: vi.fn(),
    }
    renderWithAuth(<NotificationsPage service={service} />)
    await screen.findByText('Aviso')
  }

  it('mostra quando a notificação chegou em Brasília', async () => {
    await showCreatedAt(NIGHT_IN_BRASILIA)

    expect(screen.getByText(/^19\/11\/2026,? 22:30$/)).toBeInTheDocument()
  })

  it('não desloca o dia de um instante logo depois da meia-noite de Brasília', async () => {
    await showCreatedAt(MORNING_IN_BRASILIA)

    expect(screen.getByText(/^20\/11\/2026,? 00:30$/)).toBeInTheDocument()
  })
})

describe('Auditoria de políticas', () => {
  it('mostra o horário de cada registro em Brasília', async () => {
    const entry: AuditEntry = {
      key: 'a1', action: 'edicao', date: '2026-11-17T18:30:00Z', userId: 'u1', policyId: 'p2',
      before: { nome: 'Antiga', ativa: true }, after: { nome: 'Nova', ativa: true },
    }
    const service = { listAudit: vi.fn().mockResolvedValue([entry]) } as unknown as PolicyAdminService

    render(<PolicyAuditList service={service} policies={[]} userNames={new Map()} refreshKey={0} />)

    expect(await screen.findByText(/^17\/11\/2026,? 15:30$/)).toBeInTheDocument()
  })
})

describe('Política vigente (campo "Data da despesa")', () => {
  function showCard() {
    const service = { getEffectivePolicy: vi.fn() } as unknown as PolicyAdminService
    render(<EffectivePolicyCard service={service} />)
    return screen.getByLabelText('Data da despesa') as HTMLInputElement
  }

  it('começa em hoje no fuso de Brasília, e não em hoje em UTC', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(NIGHT_IN_BRASILIA))

    expect(showCard().value).toBe('2026-11-19')
  })

  it('começa no dia novo assim que passa da meia-noite em Brasília', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(MORNING_IN_BRASILIA))

    expect(showCard().value).toBe('2026-11-20')
  })
})

describe('Simulador de política (campo "Data da despesa")', () => {
  const policy = { id: 'policy-1', tenant_id: 'tenant-1', nome: 'Política ativa', versao: 1, vigente_desde: '2026-01-01', ativa: true }
  const category = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Alimentação', active: true }
  const policies = { listPolicies: vi.fn().mockResolvedValue([policy]) } as unknown as PolicyService
  const categories = { list: vi.fn().mockResolvedValue([category]) } as unknown as CategoryService
  const simulator = { simulate: vi.fn() } as unknown as PolicySimulationService

  async function showSimulator() {
    renderWithAuth(<PolicySimulatorPage service={policies} categories={categories} simulator={simulator} />)
    await screen.findByRole('option', { name: /Política ativa/ })
    return screen.getByLabelText('Data da despesa') as HTMLInputElement
  }

  it('começa em hoje no fuso de Brasília, e não em hoje em UTC', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(NIGHT_IN_BRASILIA))

    const date = await showSimulator()

    expect(date.value).toBe('2026-11-19')
  })

  it('começa no dia novo assim que passa da meia-noite em Brasília', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(MORNING_IN_BRASILIA))

    const date = await showSimulator()

    expect(date.value).toBe('2026-11-20')
  })
})
