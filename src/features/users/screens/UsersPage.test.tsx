import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../auth/services/auth-errors'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import type { UserAdminService } from '../services/user-admin-service'
import type { InviteEntry, ManagedUser } from '../types'
import { UsersPage } from './UsersPage'

const self: ManagedUser = { id: 'user-1', name: 'Pessoa Teste', email: 'pessoa@credly.test', role: 'admin', active: true }
const ana: ManagedUser = { id: 'u-ana', name: 'Ana Souza', email: 'ana@empresa.com', role: 'colaborador', active: true }
const bia: ManagedUser = { id: 'u-bia', name: 'Bia Lima', email: 'bia@empresa.com', role: 'financeiro', active: false }

const pendingInvite: InviteEntry = {
  id: 'inv-1', email: 'novo@empresa.com', role: 'colaborador', status: 'pending',
  createdAt: '2026-11-10T10:00:00Z', expiresAt: '2026-11-17T10:00:00Z',
}
const acceptedInvite: InviteEntry = { ...pendingInvite, id: 'inv-2', email: 'aceito@empresa.com', status: 'accepted' }

function makeService(overrides: Partial<UserAdminService> = {}): UserAdminService {
  return {
    listUsers: vi.fn().mockResolvedValue([self, ana, bia]),
    inviteUser: vi.fn().mockResolvedValue({ invitationId: 'inv-9', email: 'novo@empresa.com', role: 'colaborador', expiresAt: '2026-11-26T10:00:00Z' }),
    updateUser: vi.fn(async (id, update) => ({ ...(id === ana.id ? ana : bia), ...update })),
    deactivateUser: vi.fn().mockResolvedValue(undefined),
    anonymizeUser: vi.fn(async () => ({ ...bia, name: 'Usuário anonimizado' })),
    importCsv: vi.fn().mockResolvedValue({ totalRows: 3, acceptedCount: 2, rejectedCount: 1, accepted: [], rejected: [{ line: 4, name: 'X', email: 'x', role: 'user', reasons: ['e-mail inválido'] }] }),
    listInvites: vi.fn().mockResolvedValue([pendingInvite, acceptedInvite]),
    resendInvite: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

function renderUsers(service: UserAdminService) {
  return renderWithAuth(<UsersPage service={service} />, 'admin', { user: { id: 'user-1' } })
}

const row = (name: string) => screen.getByRole('row', { name: new RegExp(name) })

describe('/app/admin/usuarios', () => {
  it('lista a equipe com perfil e situação; não oferece desativar a si mesmo', async () => {
    renderUsers(makeService())

    expect(await screen.findByText('Ana Souza')).toBeInTheDocument()
    expect(within(row('Ana Souza')).getByText('Colaborador')).toBeInTheDocument()
    expect(within(row('Bia Lima')).getByText('Financeiro')).toBeInTheDocument()
    expect(within(row('Bia Lima')).getByText('Inativo')).toBeInTheDocument()
    expect(within(row('Pessoa Teste')).getByText('(você)')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Desativar Pessoa Teste' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desativar Ana Souza' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Anonimizar Ana Souza' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Anonimizar Bia Lima' })).toBeInTheDocument()
  })

  // Regressão (revisão M4): um convite que vence às 22:00 em Brasília mostrava o dia seguinte (UTC).
  it('mostra o envio e o vencimento do convite no dia e hora de Brasília', async () => {
    const invite: InviteEntry = { ...pendingInvite, createdAt: '2026-11-13T12:00:00Z', expiresAt: '2026-11-20T01:00:00Z' }
    renderUsers(makeService({ listInvites: vi.fn().mockResolvedValue([invite]) }))

    expect(await screen.findByText(/enviado em 13\/11\/2026,? 09:00 · vale até 19\/11\/2026,? 22:00/)).toBeInTheDocument()
  })

  it('mostra o erro ao carregar a equipe e não uma lista vazia', async () => {
    renderUsers(makeService({ listUsers: vi.fn().mockRejectedValue(new ApiError('Apenas admin do tenant pode gerenciar usuários', 403)) }))

    expect(await screen.findByText('Apenas admin do tenant pode gerenciar usuários')).toBeInTheDocument()
    expect(screen.queryByText('Nenhum usuário cadastrado')).not.toBeInTheDocument()
  })

  it('convida com o perfil escolhido e recarrega a lista de convites', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderUsers(service)

    await screen.findByText('Ana Souza')
    await user.type(screen.getByLabelText('E-mail corporativo'), 'novo@empresa.com')
    await user.selectOptions(screen.getByLabelText('Perfil'), 'financeiro')
    await user.click(screen.getByRole('button', { name: 'Enviar convite' }))

    await waitFor(() => expect(service.inviteUser).toHaveBeenCalledWith({ email: 'novo@empresa.com', role: 'financeiro' }))
    expect(await screen.findByText(/Convite enviado para novo@empresa.com/)).toBeInTheDocument()
    await waitFor(() => expect(service.listInvites).toHaveBeenCalledTimes(2))
  })

  it('valida o e-mail do convite e mostra o erro do backend', async () => {
    const service = makeService({ inviteUser: vi.fn().mockRejectedValue(new ApiError('Usuário já cadastrado neste tenant', 409)) })
    const user = userEvent.setup()
    renderUsers(service)

    await screen.findByText('Ana Souza')
    await user.type(screen.getByLabelText('E-mail corporativo'), 'invalido')
    await user.click(screen.getByRole('button', { name: 'Enviar convite' }))
    expect(screen.getByText('Informe um e-mail corporativo válido.')).toBeInTheDocument()
    expect(service.inviteUser).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('E-mail corporativo'))
    await user.type(screen.getByLabelText('E-mail corporativo'), 'ana@empresa.com')
    await user.click(screen.getByRole('button', { name: 'Enviar convite' }))
    expect(await screen.findByText('Usuário já cadastrado neste tenant')).toBeInTheDocument()
  })

  it('edita nome e perfil enviando só o que mudou', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderUsers(service)

    await user.click(await screen.findByRole('button', { name: 'Editar Ana Souza' }))
    const dialog = screen.getByRole('dialog', { name: 'Editar Ana Souza' })
    await user.selectOptions(within(dialog).getByLabelText('Perfil'), 'admin')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(service.updateUser).toHaveBeenCalledWith('u-ana', { role: 'admin' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(within(row('Ana Souza')).getByText('Admin')).toBeInTheDocument()
  })

  it('não deixa o admin mudar o próprio perfil', async () => {
    const user = userEvent.setup()
    renderUsers(makeService())

    await user.click(await screen.findByRole('button', { name: 'Editar Pessoa Teste' }))

    expect(within(screen.getByRole('dialog')).getByLabelText('Perfil')).toBeDisabled()
  })

  it('desativa depois da confirmação e passa a mostrar Anonimizar', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderUsers(service)

    await user.click(await screen.findByRole('button', { name: 'Desativar Ana Souza' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Desativar Ana Souza?' })
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar desativação' }))

    await waitFor(() => expect(service.deactivateUser).toHaveBeenCalledWith('u-ana'))
    expect(await screen.findByText('Ana Souza foi desativado.')).toBeInTheDocument()
    expect(within(row('Ana Souza')).getByText('Inativo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Anonimizar Ana Souza' })).toBeInTheDocument()
  })

  it('só anonimiza depois de marcar a confirmação de irreversibilidade', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderUsers(service)

    await user.click(await screen.findByRole('button', { name: 'Anonimizar Bia Lima' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Anonimizar Bia Lima?' })
    const confirm = within(dialog).getByRole('button', { name: 'Anonimizar usuário' })
    expect(confirm).toBeDisabled()
    expect(within(dialog).getByText(/irreversível/, { selector: 'strong' })).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Motivo (opcional)'), 'Pedido do titular')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Entendo que esta ação é irreversível' }))
    await user.click(confirm)

    await waitFor(() => expect(service.anonymizeUser).toHaveBeenCalledWith('u-bia', 'Pedido do titular'))
    expect(await screen.findByText('Dados pessoais anonimizados.')).toBeInTheDocument()
    expect(screen.getByText('Usuário anonimizado')).toBeInTheDocument()
  })

  it('mostra o 409 da anonimização e mantém o diálogo aberto', async () => {
    const service = makeService({ anonymizeUser: vi.fn().mockRejectedValue(new ApiError('Usuário já anonimizado', 409)) })
    const user = userEvent.setup()
    renderUsers(service)

    await user.click(await screen.findByRole('button', { name: 'Anonimizar Bia Lima' }))
    const dialog = screen.getByRole('alertdialog')
    await user.click(within(dialog).getByRole('checkbox'))
    await user.click(within(dialog).getByRole('button', { name: 'Anonimizar usuário' }))

    expect(await within(dialog).findByText('Usuário já anonimizado')).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('importa o CSV e mostra as linhas rejeitadas com o motivo', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderUsers(service)

    await screen.findByText('Ana Souza')
    await user.click(screen.getByRole('button', { name: 'Importar CSV' }))
    expect(screen.getByText('Escolha um arquivo CSV.')).toBeInTheDocument()

    const file = new File(['nome,email,role'], 'usuarios.csv', { type: 'text/csv' })
    await user.upload(screen.getByLabelText('Arquivo CSV'), file)
    await user.click(screen.getByRole('button', { name: 'Importar CSV' }))

    await waitFor(() => expect(service.importCsv).toHaveBeenCalledWith(file))
    expect(await screen.findByText(/linhas aceitas/)).toHaveTextContent('2 linhas aceitas de 3 · 1 rejeitada')
    expect(screen.getByRole('cell', { name: 'e-mail inválido' })).toBeInTheDocument()
  })

  it('mostra o erro do CSV quando o backend recusa o arquivo', async () => {
    const service = makeService({ importCsv: vi.fn().mockRejectedValue(new ApiError('Cabeçalho do CSV inválido', 422)) })
    const user = userEvent.setup()
    renderUsers(service)

    await screen.findByText('Ana Souza')
    await user.upload(screen.getByLabelText('Arquivo CSV'), new File(['x'], 'ruim.csv', { type: 'text/csv' }))
    await user.click(screen.getByRole('button', { name: 'Importar CSV' }))

    expect(await screen.findByText('Cabeçalho do CSV inválido')).toBeInTheDocument()
  })

  it('lista os convites e reenvia só os que não foram aceitos', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderUsers(service)

    await screen.findByText('novo@empresa.com')
    expect(screen.getByText('Pendente')).toBeInTheDocument()
    expect(screen.getByText('Aceito')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Reenviar' })).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Reenviar' }))

    await waitFor(() => expect(service.resendInvite).toHaveBeenCalledWith('inv-1'))
    expect(await screen.findByText('Convite reenviado para novo@empresa.com.')).toBeInTheDocument()
  })

  it('mostra o erro da lista de convites com nova tentativa', async () => {
    const listInvites = vi.fn()
      .mockRejectedValueOnce(new ApiError('Serviço indisponível', 503))
      .mockResolvedValue([pendingInvite])
    const user = userEvent.setup()
    renderUsers(makeService({ listInvites }))

    expect(await screen.findByText('Serviço indisponível')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('novo@empresa.com')).toBeInTheDocument()
  })
})
