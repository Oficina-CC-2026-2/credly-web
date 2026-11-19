import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../auth/auth-context-definition'
import type { CategoryService } from '../onboarding/categories/category-service'
import { CategoryManager } from '../onboarding/categories/CategoryManager'
import { InvitationManager } from '../onboarding/invitations/InvitationManager'
import type { InvitationService } from '../onboarding/invitations/invitation-service'
import type { OnboardingService } from '../onboarding/onboarding-service'
import { OnboardingPage } from '../onboarding/screens/OnboardingPage'
import { PolicySimulatorPage } from '../policies/screens/PolicySimulatorPage'
import type { PolicyService } from '../policies/services/policy-service'
import type { PolicySimulationService } from '../policies/simulation/policy-simulation-service'
import type { TenantService } from '../tenants/services/tenant-service'
import { TenantSettingsPage } from '../tenants/screens/TenantSettingsPage'
import { TenantStatusPage } from '../tenants/screens/TenantStatusPage'

function authValue(role: 'admin' | 'super_admin' = 'admin'): AuthContextValue {
  const isAdmin = role === 'admin'
  return { user: { id: 'user-1', name: 'Pessoa', email: 'pessoa@credly.test', role, tenantId: isAdmin ? 'tenant-1' : null, tenantName: isAdmin ? 'Empresa A' : null }, tenant: isAdmin ? { id: 'tenant-1', name: 'Empresa A' } : null, role, permissions: [], permissionsSource: 'demo-role-fallback', isAuthenticated: true, isLoading: false, login: vi.fn(), logout: vi.fn().mockResolvedValue(undefined), refreshSession: vi.fn(), hasRole: (...roles) => roles.includes(role), hasPermission: () => true }
}

const tenant = { id: 'tenant-1', name: 'Empresa A', cnpj: '12345678000190', plan: 'Profissional', status: 'active' as const }
const tenantService: TenantService = { getCurrentTenant: vi.fn().mockResolvedValue(tenant), updateCurrentTenant: vi.fn(async (input) => ({ ...tenant, ...input })), listTenants: vi.fn().mockResolvedValue([tenant, { ...tenant, id: 'tenant-2', name: 'Empresa Suspensa', status: 'suspended' }]), updateTenantStatus: vi.fn(async (id, status) => ({ ...tenant, id, status })) }
const categories = [{ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Alimentação', active: true }]
const categoryService: CategoryService = { list: vi.fn().mockResolvedValue(categories), create: vi.fn(), update: vi.fn(), setActive: vi.fn(), remove: vi.fn() }
const policyService: PolicyService = { listPolicies: vi.fn().mockResolvedValue([{ id: 'policy-1', tenant_id: 'tenant-1', nome: 'Política ativa', versao: 2, vigente_desde: '2026-09-30', ativa: true }]), listRules: vi.fn().mockResolvedValue([]), createRule: vi.fn(), updateRule: vi.fn(), deleteRule: vi.fn() }
const invitationService: InvitationService = { invite: vi.fn(async (input) => ({ ...input, id: 'invite-1', status: 'sent' })) }
const progressService: OnboardingService = { load: vi.fn().mockResolvedValue({ currentStep: 'empresa', currentStepIndex: 0, completedSteps: [], status: 'in_progress', persistence: 'api' }), save: vi.fn(async (_scope, progress) => progress), complete: vi.fn().mockResolvedValue({ currentStep: 'usuarios', currentStepIndex: 3, completedSteps: ['empresa', 'categorias', 'politica', 'usuarios'], status: 'completed', persistence: 'api' }), reset: vi.fn().mockResolvedValue(undefined) }

function renderWithAuth(ui: React.ReactNode, role: 'admin' | 'super_admin' = 'admin') { return render(<AuthContext.Provider value={authValue(role)}><MemoryRouter>{ui}</MemoryRouter></AuthContext.Provider>) }

describe('fluxos de Frontend da Sprint 3', () => {
  it('S3-03 carrega, mantém campos protegidos e salva somente o nome', async () => {
    const user = userEvent.setup()
    renderWithAuth(<TenantSettingsPage service={tenantService} />)
    const name = await screen.findByLabelText('Nome da empresa')
    expect(screen.getByLabelText('CNPJ')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Plano')).toHaveAttribute('readonly')
    await user.clear(name); await user.type(name, 'Empresa Renomeada'); await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(tenantService.updateCurrentTenant).toHaveBeenCalledWith({ name: 'Empresa Renomeada' }))
    expect(await screen.findByText('Dados da empresa atualizados com sucesso.')).toBeInTheDocument()
  })

  it('S3-03 valida e permite cancelar alterações', async () => {
    const user = userEvent.setup(); renderWithAuth(<TenantSettingsPage service={tenantService} />)
    const name = await screen.findByLabelText('Nome da empresa'); await user.clear(name); await user.type(name, 'X'); await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(screen.getByText('O nome deve ter pelo menos 2 caracteres.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar alterações' })); expect(name).toHaveValue('Empresa A')
  })

  it('S3-07 lista, busca, confirma e suspende um tenant', async () => {
    const user = userEvent.setup(); renderWithAuth(<TenantStatusPage service={tenantService} />, 'super_admin')
    expect(await screen.findByText('Empresa A')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Buscar por nome ou CNPJ'), 'Empresa A')
    await user.click(screen.getByRole('button', { name: 'Suspender' })); expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirmar suspensão' }))
    await waitFor(() => expect(tenantService.updateTenantStatus).toHaveBeenCalledWith('tenant-1', 'suspended'))
  })

  it('S3-07 cancela uma ação e reativa um tenant suspenso', async () => {
    const user = userEvent.setup(); renderWithAuth(<TenantStatusPage service={tenantService} />, 'super_admin')
    await screen.findByText('Empresa Suspensa')
    await user.click(screen.getByRole('button', { name: 'Suspender' })); await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reativar' })); await user.click(screen.getByRole('button', { name: 'Confirmar reativação' }))
    await waitFor(() => expect(tenantService.updateTenantStatus).toHaveBeenCalledWith('tenant-2', 'active'))
  })

  it('S3-08 gerencia categorias com validação e confirmação de remoção', async () => {
    const items = [...categories]
    const service: CategoryService = {
      list: vi.fn(async () => items),
      create: vi.fn(async ({ name }) => ({ id: 'category-new', name, active: true })),
      update: vi.fn(async (id, { name }) => ({ id, name, active: true })),
      setActive: vi.fn(async (id, active) => ({ ...items[0], id, active })),
      remove: vi.fn().mockResolvedValue(undefined),
    }
    const user = userEvent.setup(); renderWithAuth(<CategoryManager service={service} />)
    await screen.findByText('Alimentação'); await user.type(screen.getByLabelText('Nome da categoria'), 'X'); await user.click(screen.getByRole('button', { name: 'Adicionar categoria' }))
    expect(screen.getByText('Informe um nome entre 2 e 100 caracteres.')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Nome da categoria')); await user.type(screen.getByLabelText('Nome da categoria'), 'Hospedagem'); await user.click(screen.getByRole('button', { name: 'Adicionar categoria' }))
    await waitFor(() => expect(service.create).toHaveBeenCalledWith({ name: 'Hospedagem' }))
    await user.click(screen.getAllByRole('button', { name: 'Remover' })[0]); expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirmar remoção' })); await waitFor(() => expect(service.remove).toHaveBeenCalledWith(categories[0].id))
  })

  it('S3-08 valida, prepara, remove e envia convites', async () => {
    const service: InvitationService = { invite: vi.fn(async (input) => ({ ...input, id: 'sent-1', status: 'sent' })) }
    const user = userEvent.setup(); renderWithAuth(<InvitationManager service={service} />)
    // a API ignora o nome (POST /users só aceita e-mail e papel): o formulário não o coleta
    expect(screen.queryByLabelText('Nome')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Adicionar à lista' })); expect(screen.getByLabelText('E-mail corporativo')).toHaveAttribute('aria-invalid', 'true')
    await user.type(screen.getByLabelText('E-mail corporativo'), 'maria@empresa.com'); await user.click(screen.getByRole('button', { name: 'Adicionar à lista' }))
    expect(screen.getByText('maria@empresa.com')).toBeInTheDocument(); expect(screen.getByText('Colaborador', { selector: 'span' })).toBeInTheDocument(); await user.click(screen.getByRole('button', { name: 'Remover' })); expect(screen.queryByText('maria@empresa.com')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('E-mail corporativo'), 'joao@empresa.com'); await user.selectOptions(screen.getByLabelText('Perfil'), 'admin'); await user.click(screen.getByRole('button', { name: 'Adicionar à lista' })); await user.click(screen.getByRole('button', { name: 'Enviar convites' }))
    await waitFor(() => expect(service.invite).toHaveBeenCalledWith({ email: 'joao@empresa.com', role: 'admin' })); expect(await screen.findByText('Convites enviados com sucesso.')).toBeInTheDocument()
  })

  it('S3-08 permite convidar com o perfil Financeiro', async () => {
    const service: InvitationService = { invite: vi.fn(async (input) => ({ ...input, id: 'sent-2', status: 'sent' })) }
    const user = userEvent.setup(); renderWithAuth(<InvitationManager service={service} />)
    await user.type(screen.getByLabelText('E-mail corporativo'), 'fin@empresa.com'); await user.selectOptions(screen.getByLabelText('Perfil'), 'financeiro')
    await user.click(screen.getByRole('button', { name: 'Adicionar à lista' })); await user.click(screen.getByRole('button', { name: 'Enviar convites' }))
    await waitFor(() => expect(service.invite).toHaveBeenCalledWith({ email: 'fin@empresa.com', role: 'financeiro' }))
  })

  it('S3-08 avança pelas quatro etapas, persiste e conclui', async () => {
    const user = userEvent.setup()
    renderWithAuth(<OnboardingPage progressService={progressService} tenants={tenantService} categories={categoryService} policyService={policyService} invitations={invitationService} />)
    await waitFor(() => expect(document.getElementById('onboarding-step-empresa')).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Salvar e continuar' })); await waitFor(() => expect(document.getElementById('onboarding-step-categorias')).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Salvar e continuar' })); await waitFor(() => expect(document.getElementById('onboarding-step-politica')).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Salvar e continuar' })); await waitFor(() => expect(document.getElementById('onboarding-step-usuarios')).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Concluir onboarding' })); expect(await screen.findByRole('heading', { name: 'Empresa pronta para começar' })).toBeInTheDocument()
  })

  it('S3-08 permite pular e voltar ao painel', async () => {
    const user = userEvent.setup()
    render(<AuthContext.Provider value={authValue()}><MemoryRouter initialEntries={['/app/admin/onboarding']}><Routes><Route path="/app/admin/onboarding" element={<OnboardingPage progressService={progressService} tenants={tenantService} categories={categoryService} policyService={policyService} invitations={invitationService} />} /><Route path="/app/admin" element={<h1>Área Admin</h1>} /></Routes></MemoryRouter></AuthContext.Provider>)
    await waitFor(() => expect(document.getElementById('onboarding-step-empresa')).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Pular por agora' }))
    expect(await screen.findByRole('heading', { name: 'Área Admin' })).toBeInTheDocument()
  })

  it('S3-15 valida o formulário e mostra resultado sem persistência', async () => {
    const simulator: PolicySimulationService = { simulate: vi.fn().mockResolvedValue({ status: 'alerta', reasons: ['Requer atenção'], warnings: ['Apresente comprovante'], violations: [], appliedRules: [{ id: 'r1', label: 'Limite', outcome: 'Acima do valor' }], persisted: false }) }
    const user = userEvent.setup(); renderWithAuth(<PolicySimulatorPage service={policyService} categories={categoryService} simulator={simulator} />)
    await screen.findByRole('option', { name: 'Política ativa · v2 · ativa' }); await user.type(screen.getByLabelText('Valor em BRL'), '150,50'); await user.click(screen.getByRole('button', { name: 'Executar simulação' }))
    await waitFor(() => expect(simulator.simulate).toHaveBeenCalledWith(expect.objectContaining({ policyId: 'policy-1', categoryId: categories[0].id, amount: '150.50' })))
    expect(await screen.findByRole('heading', { name: 'Alerta' })).toBeInTheDocument(); expect(screen.getByText('Resultado apenas informativo — nada foi persistido.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nova simulação' })); expect(screen.getByRole('heading', { name: 'Aguardando simulação' })).toBeInTheDocument()
  })

  it('S3-15 envia has_receipt (desmarcado por padrão) e mostra o veredito de cada regra, as violações e os alertas', async () => {
    const result = {
      status: 'violacao', persisted: false,
      reasons: ['Alimentação acima do limite de R$ 80,00'],
      warnings: ['Alimentação perto do limite diário'],
      violations: ['Alimentação acima do limite de R$ 80,00'],
      appliedRules: [
        { id: 'r1', label: 'Alimentação: limite por despesa de R$ 80,00', outcome: 'Violada' },
        { id: 'r2', label: 'Alimentação: limite diário de R$ 150,00', outcome: 'Alerta' },
        { id: 'r3', label: 'Alimentação: comprovante obrigatório', outcome: 'Aprovada' },
      ],
    }
    const simulator: PolicySimulationService = { simulate: vi.fn().mockResolvedValue(result) }
    const user = userEvent.setup(); renderWithAuth(<PolicySimulatorPage service={policyService} categories={categoryService} simulator={simulator} />)
    await screen.findByRole('option', { name: 'Política ativa · v2 · ativa' })
    const receipt = screen.getByLabelText('Despesa com comprovante anexado')
    expect(receipt).not.toBeChecked()
    await user.type(screen.getByLabelText('Valor em BRL'), '120,00'); await user.click(screen.getByRole('button', { name: 'Executar simulação' }))
    await waitFor(() => expect(simulator.simulate).toHaveBeenLastCalledWith(expect.objectContaining({ amount: '120.00', hasReceipt: false })))

    expect(await screen.findByRole('heading', { name: 'Violação' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Violações' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Alertas' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Regras avaliadas' })).toBeInTheDocument()
    expect(screen.getByText('Alimentação perto do limite diário')).toBeInTheDocument()
    // o motivo que já está em Violações não se repete em Motivos
    expect(screen.getAllByText('Alimentação acima do limite de R$ 80,00')).toHaveLength(1)
    expect(screen.queryByRole('heading', { name: 'Motivos' })).not.toBeInTheDocument()
    const ruleItem = (label: string) => screen.getByText(label).closest('li') as HTMLElement
    expect(within(ruleItem('Alimentação: limite por despesa de R$ 80,00')).getByText('Violada')).toHaveClass('status-badge--violacao')
    expect(within(ruleItem('Alimentação: limite diário de R$ 150,00')).getByText('Alerta')).toHaveClass('status-badge--alerta')
    expect(within(ruleItem('Alimentação: comprovante obrigatório')).getByText('Aprovada')).toHaveClass('status-badge')

    await user.click(screen.getByRole('button', { name: 'Nova simulação' }))
    await user.click(receipt)
    await user.type(screen.getByLabelText('Valor em BRL'), '120,00'); await user.click(screen.getByRole('button', { name: 'Executar simulação' }))
    await waitFor(() => expect(simulator.simulate).toHaveBeenLastCalledWith(expect.objectContaining({ hasReceipt: true })))
  })

  it('S3-15 avisa quando a categoria não tem regras na política', async () => {
    const simulator: PolicySimulationService = { simulate: vi.fn().mockResolvedValue({ status: 'conforme', reasons: ['Despesa conforme a política'], warnings: [], violations: [], appliedRules: [], persisted: false }) }
    const user = userEvent.setup(); renderWithAuth(<PolicySimulatorPage service={policyService} categories={categoryService} simulator={simulator} />)
    await screen.findByRole('option', { name: 'Política ativa · v2 · ativa' })
    await user.type(screen.getByLabelText('Valor em BRL'), '10,00'); await user.click(screen.getByRole('button', { name: 'Executar simulação' }))

    expect(await screen.findByRole('heading', { name: 'Conforme' })).toBeInTheDocument()
    expect(screen.getByText('Despesa conforme a política')).toBeInTheDocument()
    expect(screen.getByText('Esta categoria não tem regras na política selecionada.')).toBeInTheDocument()
  })
})
