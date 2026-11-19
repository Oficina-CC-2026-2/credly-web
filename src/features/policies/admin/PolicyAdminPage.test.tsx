import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../auth/services/auth-errors'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import { userAdminService } from '../../users/services/user-admin-service'
import type { ReimbursementPolicy } from '../types'
import { PolicyAdminPage } from './PolicyAdminPage'
import type { PolicyAdminService } from './policy-admin-service'
import type { AuditEntry } from './types'

const active: ReimbursementPolicy = { id: 'p2', tenant_id: 't1', nome: 'Política Padrão', versao: 2, vigente_desde: '2026-06-01', ativa: true }
const old: ReimbursementPolicy = { id: 'p1', tenant_id: 't1', nome: 'Política Padrão', versao: 1, vigente_desde: '2026-01-01', ativa: false }

const auditEntry: AuditEntry = {
  key: 'a1', action: 'edicao', date: '2026-11-17T18:30:00Z', userId: 'u1', policyId: 'p2',
  before: { nome: 'Antiga', ativa: true }, after: { nome: 'Política Padrão', ativa: true },
}

function makeService(overrides: Partial<PolicyAdminService> = {}): PolicyAdminService {
  return {
    listPolicies: vi.fn().mockResolvedValue([active, old]),
    createPolicy: vi.fn(async (input) => ({ ...active, id: 'p3', nome: input.nome, versao: input.versao ?? 1 })),
    updatePolicy: vi.fn(async (_id, input) => ({ ...active, ...input })),
    deletePolicy: vi.fn().mockResolvedValue(undefined),
    getEffectivePolicy: vi.fn().mockResolvedValue(active),
    listAudit: vi.fn().mockResolvedValue([auditEntry]),
    ...overrides,
  }
}

const users = () => Promise.resolve([{ id: 'u1', name: 'Ana Gestora' }])

function renderPage(service: PolicyAdminService) {
  return renderWithAuth(<PolicyAdminPage service={service} loadUserNames={users} />)
}

describe('/app/admin/policies/gestao', () => {
  it('lista as versões com situação e mostra a auditoria com o nome de quem alterou', async () => {
    renderPage(makeService())

    const list = await screen.findByRole('list', { name: 'Versões da política' })
    expect(within(list).getByText('Ativa')).toBeInTheDocument()
    expect(within(list).getByText('Inativa')).toBeInTheDocument()
    expect(within(list).getByText(/Versão 2 · vigente desde 01\/06\/2026/)).toBeInTheDocument()
    expect(await screen.findByText('Ana Gestora')).toBeInTheDocument()
    expect(screen.getByText('Nome: Antiga → Política Padrão')).toBeInTheDocument()
    expect(screen.getByText('Edição')).toBeInTheDocument()
  })

  it('mostra o erro ao listar em vez de uma lista vazia', async () => {
    renderPage(makeService({ listPolicies: vi.fn().mockRejectedValue(new ApiError('Operation not permitted', 403)) }))

    expect(await screen.findByText('Operation not permitted')).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma política cadastrada')).not.toBeInTheDocument()
  })

  it('valida e cria uma política, recarregando a lista e a auditoria', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderPage(service)

    await screen.findByText(/Versão 2/)
    await user.click(screen.getByRole('button', { name: 'Nova política' }))
    const dialog = screen.getByRole('dialog', { name: 'Nova política' })
    await user.click(within(dialog).getByRole('button', { name: 'Criar política' }))
    expect(within(dialog).getByText('Informe o nome da política.')).toBeInTheDocument()
    expect(within(dialog).getByText('Informe a data de início da vigência.')).toBeInTheDocument()
    expect(service.createPolicy).not.toHaveBeenCalled()

    await user.type(within(dialog).getByLabelText('Nome'), 'Política 2027')
    await user.type(within(dialog).getByLabelText('Vigente desde'), '2027-01-01')
    // a versão já vem sugerida (maior versão existente + 1), porque o backend recusa repetir uma versão
    expect(within(dialog).getByLabelText(/Versão/)).toHaveValue(3)
    await user.click(within(dialog).getByLabelText('Política ativa'))
    await user.click(within(dialog).getByRole('button', { name: 'Criar política' }))

    await waitFor(() => expect(service.createPolicy).toHaveBeenCalledWith({ nome: 'Política 2027', vigente_desde: '2027-01-01', ativa: true, versao: 3 }))
    expect(await screen.findByText('Política Política 2027 criada na versão 3.')).toBeInTheDocument()
    await waitFor(() => expect(service.listPolicies).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(service.listAudit).toHaveBeenCalledTimes(2))
  })

  it('edita enviando só os campos alterados e mostra o 409 de versão histórica', async () => {
    const updatePolicy = vi.fn()
      .mockRejectedValueOnce(new ApiError('Versão histórica não pode ser alterada', 409))
      .mockResolvedValue({ ...active, nome: 'Renomeada' })
    const service = makeService({ updatePolicy })
    const user = userEvent.setup()
    renderPage(service)

    await user.click(await screen.findByRole('button', { name: 'Editar Política Padrão v1' }))
    const dialog = screen.getByRole('dialog', { name: 'Editar Política Padrão' })
    await user.clear(within(dialog).getByLabelText('Nome'))
    await user.type(within(dialog).getByLabelText('Nome'), 'Renomeada')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updatePolicy).toHaveBeenCalledWith('p1', { nome: 'Renomeada' }))
    expect(await within(dialog).findByText('Versão histórica não pode ser alterada')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Política Renomeada atualizada.')).toBeInTheDocument()
  })

  it('exclui depois da confirmação e mostra o erro quando o backend recusa', async () => {
    const deletePolicy = vi.fn()
      .mockRejectedValueOnce(new ApiError('Política já usada em despesas', 409))
      .mockResolvedValue(undefined)
    const service = makeService({ deletePolicy })
    const user = userEvent.setup()
    renderPage(service)

    await user.click(await screen.findByRole('button', { name: 'Excluir Política Padrão v1' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Excluir Política Padrão?' })
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar exclusão' }))
    expect(await within(dialog).findByText('Política já usada em despesas')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Confirmar exclusão' }))
    await waitFor(() => expect(deletePolicy).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Política Política Padrão removida.')).toBeInTheDocument()
  })

  it('consulta a política vigente em uma data e mostra o erro quando não há nenhuma', async () => {
    const getEffectivePolicy = vi.fn()
      .mockResolvedValueOnce(active)
      .mockRejectedValueOnce(new ApiError('Nenhuma política vigente para a data', 404))
    const user = userEvent.setup()
    renderPage(makeService({ getEffectivePolicy }))

    await screen.findByText(/Versão 2/)
    const date = screen.getByLabelText('Data da despesa')
    await user.clear(date)
    await user.type(date, '2026-11-17')
    await user.click(screen.getByRole('button', { name: 'Consultar' }))

    expect(getEffectivePolicy).toHaveBeenCalledWith('2026-11-17')
    const result = await screen.findByLabelText('Política vigente')
    expect(within(result).getByText('Política Padrão')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Consultar' }))
    expect(await screen.findByText('Nenhuma política vigente para a data')).toBeInTheDocument()
    expect(screen.queryByLabelText('Política vigente')).not.toBeInTheDocument()
  })

  it('filtra a auditoria por política e mostra o erro com nova tentativa', async () => {
    const listAudit = vi.fn()
      .mockResolvedValueOnce([auditEntry])
      .mockRejectedValueOnce(new ApiError('Auditoria indisponível', 503))
      .mockResolvedValue([])
    const user = userEvent.setup()
    renderPage(makeService({ listAudit }))

    await screen.findByText('Edição')
    await user.selectOptions(screen.getByLabelText('Filtrar por política'), 'p1')
    await waitFor(() => expect(listAudit).toHaveBeenLastCalledWith('p1'))
    expect(await screen.findByText('Auditoria indisponível')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Nenhum registro de auditoria')).toBeInTheDocument()
  })

  // Regressão: o padrão inline de `loadUserNames` era uma função nova por render, entrava
  // nas dependências do efeito e repetia GET /users enquanto a página ficasse aberta.
  it('sem a prop loadUserNames busca os usuários uma única vez', async () => {
    const listUsers = vi.spyOn(userAdminService, 'listUsers').mockResolvedValue([
      { id: 'u1', name: 'Ana Gestora', email: 'ana@empresa.test', role: 'admin', active: true },
    ])
    try {
      renderWithAuth(<PolicyAdminPage service={makeService()} />)

      expect(await screen.findByText('Ana Gestora')).toBeInTheDocument()
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 200)) })

      expect(listUsers).toHaveBeenCalledTimes(1)
    } finally {
      listUsers.mockRestore()
    }
  })
})
