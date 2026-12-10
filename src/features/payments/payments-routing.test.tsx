import { render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../auth/auth-context-definition'
import type { BackendRole } from '../auth/types/auth'

let currentRole: BackendRole = 'financeiro'

function contextFor(role: BackendRole): AuthContextValue {
  const tenant = role === 'super_admin' ? null : { id: 'tenant-1', name: 'Empresa A' }
  return { user: { id: 'user-1', name: 'Pessoa', email: 'pessoa@empresa.com.br', role, tenantId: tenant?.id ?? null, tenantName: tenant?.name ?? null }, tenant, role, permissions: [], permissionsSource: 'demo-role-fallback', isAuthenticated: true, isLoading: false, login: vi.fn(), logout: vi.fn().mockResolvedValue(undefined), refreshSession: vi.fn(), hasRole: (...roles) => roles.includes(role), hasPermission: () => true }
}

vi.mock('../auth/AuthProvider', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <AuthContext.Provider value={contextFor(currentRole)}>{children}</AuthContext.Provider>,
}))

vi.mock('./payment-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./payment-service')>()),
  paymentService: {
    listTrips: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 }),
    getTripPayment: vi.fn(),
    loadPaymentIndex: vi.fn().mockResolvedValue(new Map()),
    listBatches: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 }),
    getBatch: vi.fn(),
    createBatch: vi.fn(),
    markPaid: vi.fn(),
    markFailed: vi.fn(),
    exportAccounting: vi.fn(),
  },
}))

vi.mock('../privacy/privacy-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../privacy/privacy-service')>()),
  privacyService: { exportMyData: vi.fn(), exportUserData: vi.fn() },
}))

const { App } = await import('../../App')

function renderAt(path: string, role: BackendRole) {
  currentRole = role
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

const denied = () => screen.findByRole('heading', { level: 1, name: 'Acesso não permitido' })

describe('rotas de pagamento, exportação contábil e privacidade', () => {
  beforeEach(() => { currentRole = 'financeiro' })

  it.each([
    ['/app/financeiro/pagamentos', 'Pagamentos'],
    ['/app/financeiro/lotes', 'Lotes de pagamento'],
    ['/app/financeiro/exportacao', 'Exportação contábil'],
    ['/app/admin/pagamentos', 'Pagamentos'],
    ['/app/admin/lotes', 'Lotes de pagamento'],
    ['/app/admin/exportacao', 'Exportação contábil'],
  ])('financeiro e admin abrem %s', async (path, title) => {
    for (const role of ['financeiro', 'admin'] as const) {
      const view = renderAt(path, role)
      expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
      view.unmount()
    }
  })

  it.each([
    ['colaborador', '/app/financeiro/pagamentos'],
    ['colaborador', '/app/financeiro/lotes'],
    ['colaborador', '/app/financeiro/exportacao'],
    ['colaborador', '/app/admin/pagamentos'],
    ['colaborador', '/app/admin/lotes'],
    ['colaborador', '/app/admin/exportacao'],
    ['super_admin', '/app/financeiro/pagamentos'],
    ['super_admin', '/app/financeiro/lotes'],
    ['super_admin', '/app/admin/exportacao'],
  ] as const)('%s não acessa %s (a tela barra antes de a API responder 403)', async (role, path) => {
    renderAt(path, role)
    expect(await denied()).toBeInTheDocument()
  })

  it.each(['admin', 'financeiro', 'colaborador'] as const)('%s abre "Meus dados" em /app/privacidade', async (role) => {
    renderAt('/app/privacidade', role)
    expect(await screen.findByRole('heading', { level: 1, name: 'Meus dados' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Baixar meus dados/ })).toBeInTheDocument()
  })

  it('super admin não tem "Meus dados": não tem empresa, e a API recusaria', async () => {
    renderAt('/app/privacidade', 'super_admin')
    expect(await denied()).toBeInTheDocument()
  })

  it('o financeiro opera o pagamento: vê o menu de pagamentos, lotes e exportação', async () => {
    renderAt('/app/financeiro/pagamentos', 'financeiro')
    await screen.findByRole('heading', { level: 1, name: 'Pagamentos' })
    const nav = screen.getByRole('navigation', { name: 'Navegação da área autenticada' })
    for (const name of ['Pagamentos', 'Lotes', 'Exportação contábil', 'Meus dados']) {
      expect(within(nav).getByRole('link', { name })).toBeInTheDocument()
    }
  })

  it('o admin acompanha o pagamento em modo leitura: sem botão de criar lote', async () => {
    renderAt('/app/admin/pagamentos', 'admin')
    await screen.findByRole('heading', { level: 1, name: 'Pagamentos' })
    expect(screen.queryByRole('button', { name: /Criar lote/ })).not.toBeInTheDocument()
  })
})
