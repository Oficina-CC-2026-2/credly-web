import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../../auth/auth-context-definition'
import type { PolicyService } from '../services/policy-service'
import type { PolicyRule, ReimbursementPolicy } from '../types'
import { PoliciesPage } from './PoliciesPage'

const policy: ReimbursementPolicy = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  tenant_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  nome: 'Política nacional',
  versao: 3,
  vigente_desde: '2026-09-29',
  ativa: true,
}

const rule: PolicyRule = {
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  policy_id: policy.id,
  category_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  tipo: 'limite_por_despesa',
  valor: '80.00',
  unidade: 'BRL',
}

function authValue(): AuthContextValue {
  return {
    user: {
      id: 'user-1', name: 'Admin', email: 'admin@empresa.test', role: 'admin',
      tenantId: policy.tenant_id, tenantName: 'Empresa A',
    },
    tenant: { id: policy.tenant_id, name: 'Empresa A' },
    role: 'admin',
    permissions: ['demo:policies:manage-tenant'],
    permissionsSource: 'demo-role-fallback',
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    refreshSession: vi.fn(),
    hasRole: (...roles) => roles.includes('admin'),
    hasPermission: () => true,
  }
}

function service(overrides: Partial<PolicyService> = {}): PolicyService {
  return {
    listPolicies: vi.fn().mockResolvedValue([policy]),
    listRules: vi.fn().mockResolvedValue([rule]),
    createRule: vi.fn().mockResolvedValue({ ...rule, id: 'new-rule' }),
    updateRule: vi.fn().mockResolvedValue({ ...rule, valor: '100.00' }),
    deleteRule: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

const emptyCategoryService = {
  list: vi.fn().mockResolvedValue([]),
  create: vi.fn(),
  update: vi.fn(),
  setActive: vi.fn(),
  remove: vi.fn(),
}

function renderPage(policyService: PolicyService) {
  return render(
    <AuthContext.Provider value={authValue()}>
      <MemoryRouter>
        <PoliciesPage service={policyService} categoryService={emptyCategoryService} />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('S3-17 gestão de políticas', () => {
  it('lista a política ativa, versão, vigência e regras agrupadas por categoria', async () => {
    renderPage(service())

    expect(await screen.findByRole('heading', { name: 'Política nacional' })).toBeInTheDocument()
    expect(screen.getByText('Ativa')).toBeInTheDocument()
    expect(screen.getByText('29/09/2026')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: rule.category_id })).toBeInTheDocument()
    expect(screen.getByText('Limite por despesa')).toBeInTheDocument()
    expect(screen.getByText((content) => content.replace(/\s/g, ' ') === 'R$ 80,00')).toBeInTheDocument()
  })

  it('exibe estado vazio quando o tenant ainda não possui política', async () => {
    renderPage(service({ listPolicies: vi.fn().mockResolvedValue([]) }))
    expect(await screen.findByText('Nenhuma política disponível')).toBeInTheDocument()
  })

  it('cria uma regra com o payload exato e impede envio repetido enquanto salva', async () => {
    let release: ((value: PolicyRule) => void) | undefined
    const createRule = vi.fn(() => new Promise<PolicyRule>((resolve) => { release = resolve }))
    const policyService = service({ createRule })
    const user = userEvent.setup()
    renderPage(policyService)
    await screen.findByText('Limite por despesa')

    await user.click(screen.getByRole('button', { name: 'Nova regra' }))
    await user.type(screen.getByLabelText('ID da categoria'), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee')
    await user.type(screen.getByLabelText('Valor em BRL'), '120,50')
    await user.click(screen.getByRole('button', { name: 'Criar regra' }))

    expect(createRule).toHaveBeenCalledWith(policy.id, {
      category_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      tipo: 'limite_por_despesa',
      valor: '120.50',
      unidade: 'BRL',
    })
    expect(screen.getByRole('button', { name: 'Aguarde…' })).toBeDisabled()

    release?.({ ...rule, id: 'new-rule' })
    await screen.findByText('Regra criada com sucesso.')
  })

  it('segue o novo policy_id retornado ao criar uma regra', async () => {
    const nextPolicy = { ...policy, id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', versao: 4 }
    const nextRule = { ...rule, id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', policy_id: nextPolicy.id }
    const listPolicies = vi.fn()
      .mockResolvedValueOnce([policy])
      .mockResolvedValueOnce([nextPolicy])
    const listRules = vi.fn()
      .mockResolvedValueOnce([rule])
      .mockResolvedValueOnce([nextRule])
    const createRule = vi.fn().mockResolvedValue(nextRule)
    const policyService = service({ listPolicies, listRules, createRule })
    const user = userEvent.setup()
    renderPage(policyService)
    await screen.findByText('Limite por despesa')

    await user.click(screen.getByRole('button', { name: 'Nova regra' }))
    await user.type(screen.getByLabelText('ID da categoria'), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee')
    await user.type(screen.getByLabelText('Valor em BRL'), '120')
    await user.click(screen.getByRole('button', { name: 'Criar regra' }))

    await waitFor(() => expect(createRule).toHaveBeenCalledWith(policy.id, expect.anything()))
    await waitFor(() => expect(screen.getByLabelText('Versão da política')).toHaveValue(nextPolicy.id))
    expect(listRules).toHaveBeenLastCalledWith(nextPolicy.id)
  })

  it('edita e remove regra somente após confirmação', async () => {
    const updateRule = vi.fn().mockResolvedValue({ ...rule, valor: '100.00' })
    const deleteRule = vi.fn().mockResolvedValue(undefined)
    const policyService = service({ updateRule, deleteRule })
    const user = userEvent.setup()
    renderPage(policyService)
    await screen.findByText('Limite por despesa')

    await user.click(screen.getByRole('button', { name: 'Editar' }))
    const valueInput = screen.getByLabelText('Valor em BRL')
    await user.clear(valueInput)
    await user.type(valueInput, '100')
    await user.click(screen.getByRole('button', { name: 'Salvar nova versão' }))

    expect(updateRule).toHaveBeenCalledWith(policy.id, rule.id, expect.objectContaining({ valor: '100' }))
    await screen.findByText('Regra atualizada em uma nova versão da política.')

    await user.click(screen.getByRole('button', { name: 'Remover' }))
    expect(deleteRule).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirmar remoção' }))
    await waitFor(() => expect(deleteRule).toHaveBeenCalledWith(policy.id, rule.id))
  })

  it('recarrega a política ativa e suas regras depois de remover uma regra', async () => {
    const nextPolicy = { ...policy, id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', versao: 4 }
    const nextRule = { ...rule, id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', policy_id: nextPolicy.id }
    const listPolicies = vi.fn()
      .mockResolvedValueOnce([policy])
      .mockResolvedValueOnce([nextPolicy])
    const listRules = vi.fn()
      .mockResolvedValueOnce([rule])
      .mockResolvedValueOnce([nextRule])
    const deleteRule = vi.fn().mockResolvedValue(undefined)
    const policyService = service({ listPolicies, listRules, deleteRule })
    const user = userEvent.setup()
    renderPage(policyService)
    await screen.findByText('Limite por despesa')

    await user.click(screen.getByRole('button', { name: 'Remover' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar remoção' }))

    await waitFor(() => expect(deleteRule).toHaveBeenCalledWith(policy.id, rule.id))
    await waitFor(() => expect(screen.getByLabelText('Versão da política')).toHaveValue(nextPolicy.id))
    expect(listRules).toHaveBeenLastCalledWith(nextPolicy.id)
  })

  it('mostra erro seguro devolvido pelo serviço', async () => {
    renderPage(service({ listPolicies: vi.fn().mockRejectedValue(new Error('segredo interno')) }))
    expect(await screen.findByText('Não foi possível concluir a solicitação. Tente novamente.')).toBeInTheDocument()
    expect(screen.queryByText('segredo interno')).not.toBeInTheDocument()
  })

  it('permite editar a política ativa mesmo quando existe versão inativa mais alta', async () => {
    const activeV1 = { ...policy, versao: 1, ativa: true }
    const inactiveV3 = { ...policy, id: 'inactive-v3', versao: 3, ativa: false }
    renderPage(service({ listPolicies: vi.fn().mockResolvedValue([inactiveV3, activeV1]) }))

    await screen.findByRole('heading', { name: 'Política nacional' })
    expect(screen.getByRole('button', { name: 'Nova regra' })).toBeInTheDocument()
    expect(screen.queryByText('Versão histórica somente leitura')).not.toBeInTheDocument()
  })

  it('mantém versões históricas somente leitura', async () => {
    const historical = { ...policy, id: 'historical-policy', versao: 2, ativa: false }
    renderPage(service({
      listPolicies: vi.fn().mockResolvedValue([policy, historical]),
      listRules: vi.fn().mockResolvedValue([rule]),
    }))

    await screen.findByRole('heading', { name: 'Política nacional' })
    await userEvent.selectOptions(screen.getByLabelText('Versão da política'), historical.id)

    expect(await screen.findByText('Versão histórica somente leitura')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nova regra' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument()
  })
})
