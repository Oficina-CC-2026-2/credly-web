import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../auth/services/auth-errors'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import { approvalService } from '../services/approval-service'
import type { ApprovalQueueService } from './approval-queue-service'
import { ApprovalQueuePage } from './ApprovalQueuePage'
import type { QueuePage, QueueTrip } from './types'

function queueTrip(id: string, overrides: Partial<QueueTrip> = {}): QueueTrip {
  return {
    id, userId: 'carlos', originCity: `Cidade ${id}`, startDate: '2026-10-20', endDate: '2026-10-24',
    expenseCount: 2, total: '300.00', compliant: true, noncomplianceReason: null, submittedAt: null, ...overrides,
  }
}

function pageOf(items: QueueTrip[], overrides: Partial<QueuePage> = {}): QueuePage {
  return { items, page: 1, pageSize: 20, total: items.length, ...overrides }
}

const defaultItems = [
  queueTrip('a'),
  queueTrip('b', { userId: 'beatriz', total: '450.00' }),
  queueTrip('c', { compliant: false, noncomplianceReason: 'Hospedagem acima do limite', total: '900.00' }),
]

function makeService(overrides: Partial<ApprovalQueueService> = {}): ApprovalQueueService {
  return {
    listQueue: vi.fn().mockResolvedValue(pageOf(defaultItems)),
    approveBatch: vi.fn().mockResolvedValue({
      batchId: 'batch-1',
      approved: [{ id: 'a', tenantId: 'tenant-1', userId: 'carlos', originCity: 'Cidade a', startDate: '2026-10-20', endDate: '2026-10-24', status: 'aprovada' }],
      skipped: [{ tripId: 'b', code: 'nao_conforme', reason: 'Há despesa com alerta' }],
    }),
    ...overrides,
  }
}

const members = () => Promise.resolve([{ id: 'carlos', name: 'Carlos Souza' }, { id: 'beatriz', name: 'Beatriz Lima' }])

function renderQueue(service: ApprovalQueueService) {
  return renderWithAuth(<ApprovalQueuePage service={service} loadMembers={members} />)
}

const checkboxFor = (name: RegExp) => screen.getByRole('checkbox', { name })

describe('/app/admin/aprovacoes/fila', () => {
  it('mostra a fila com colaborador, total e conformidade; não deixa selecionar viagem fora da política', async () => {
    renderQueue(makeService())

    expect(await screen.findByText('Saída de Cidade a')).toBeInTheDocument()
    expect(await screen.findAllByText('Carlos Souza')).not.toHaveLength(0)
    expect(screen.getByText('Beatriz Lima')).toBeInTheDocument()
    expect(screen.getByText('R$ 450,00')).toBeInTheDocument()
    expect(screen.getByText('Fora da política')).toBeInTheDocument()
    expect(screen.getByText('Hospedagem acima do limite')).toBeInTheDocument()
    expect(checkboxFor(/saindo de Cidade c/)).toBeDisabled()
    expect(checkboxFor(/saindo de Cidade a/)).toBeEnabled()
  })

  // Regressão (revisão M4): o envio às 22:30 em Brasília aparecia com o dia seguinte (UTC).
  it('mostra o envio para aprovação no dia e hora de Brasília', async () => {
    renderQueue(makeService({
      listQueue: vi.fn().mockResolvedValue(pageOf([queueTrip('a', { submittedAt: '2026-11-20T01:30:00Z' })])),
    }))

    expect(await screen.findByText(/^Enviada em 19\/11\/2026,? 22:30$/)).toBeInTheDocument()
  })

  it('aprova em lote as selecionadas e mostra as ignoradas com o motivo', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(checkboxFor(/saindo de Cidade a/))
    await user.click(checkboxFor(/saindo de Cidade b/))
    expect(screen.getByText(/2 viagens selecionadas · R\$ 750,00/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Aprovar selecionadas' }))
    const confirm = screen.getByRole('alertdialog')
    expect(within(confirm).getByRole('heading', { name: 'Aprovar 2 viagens?' })).toBeInTheDocument()
    await user.click(within(confirm).getByRole('button', { name: 'Confirmar aprovação' }))

    await waitFor(() => expect(service.approveBatch).toHaveBeenCalledWith(['a', 'b']))
    const result = await screen.findByRole('dialog', { name: 'Resultado da aprovação em lote' })
    expect(within(result).getByText('1 viagem aprovada · 1 ignorada.')).toBeInTheDocument()
    expect(within(result).getByRole('list', { name: 'Viagens aprovadas' })).toHaveTextContent('Saída de Cidade a')
    const skipped = within(result).getByRole('list', { name: 'Viagens ignoradas' })
    expect(skipped).toHaveTextContent('Há despesa fora da política')
    expect(skipped).toHaveTextContent('Há despesa com alerta')

    await user.click(within(result).getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(service.listQueue).toHaveBeenCalledTimes(2))
    expect(screen.getByText('Selecione até 50 viagens conformes.')).toBeInTheDocument()
  })

  it('seleciona todas as conformes da página de uma vez', async () => {
    const user = userEvent.setup()
    renderQueue(makeService())

    await screen.findByText('Saída de Cidade a')
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar as viagens conformes desta página' }))

    expect(checkboxFor(/saindo de Cidade a/)).toBeChecked()
    expect(checkboxFor(/saindo de Cidade b/)).toBeChecked()
    expect(checkboxFor(/saindo de Cidade c/)).not.toBeChecked()
    expect(screen.getByText(/2 viagens selecionadas/)).toBeInTheDocument()
  })

  it('respeita o limite de 50 viagens por lote', async () => {
    const many = Array.from({ length: 55 }, (_, index) => queueTrip(`t${index}`))
    const user = userEvent.setup()
    renderQueue(makeService({ listQueue: vi.fn().mockResolvedValue(pageOf(many, { pageSize: 100 })) }))

    await screen.findByText('Saída de Cidade t0')
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar as viagens conformes desta página' }))

    expect(screen.getByText(/50 viagens selecionadas.*limite de 50 atingido/)).toBeInTheDocument()
    expect(checkboxFor(/saindo de Cidade t54/)).toBeDisabled()
    expect(checkboxFor(/saindo de Cidade t0/)).toBeEnabled()
  })

  it('pede somente conformes ao serviço quando o filtro é ligado', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(screen.getByRole('checkbox', { name: 'Somente conformes' }))

    await waitFor(() => expect(service.listQueue).toHaveBeenLastCalledWith({ compliantOnly: true, page: 1, pageSize: 20 }))
  })

  it('mostra o 503 da trilha de auditoria no diálogo e mantém a seleção', async () => {
    const service = makeService({
      approveBatch: vi.fn().mockRejectedValue(new ApiError('Trilha de auditoria indisponível; a decisão não foi registrada', 503)),
    })
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(checkboxFor(/saindo de Cidade a/))
    await user.click(screen.getByRole('button', { name: 'Aprovar selecionadas' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar aprovação' }))

    expect(await screen.findByText('Trilha de auditoria indisponível; a decisão não foi registrada')).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Resultado da aprovação em lote' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(checkboxFor(/saindo de Cidade a/)).toBeChecked()
  })

  it('mostra o erro da API ao carregar a fila e não uma fila vazia', async () => {
    renderQueue(makeService({ listQueue: vi.fn().mockRejectedValue(new ApiError('Apenas admin do tenant pode aprovar', 403)) }))

    expect(await screen.findByText('Apenas admin do tenant pode aprovar')).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma viagem esperando decisão')).not.toBeInTheDocument()
  })

  it('mostra o estado vazio', async () => {
    renderQueue(makeService({ listQueue: vi.fn().mockResolvedValue(pageOf([])) }))

    expect(await screen.findByText('Nenhuma viagem esperando decisão')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aprovar selecionadas' })).toBeDisabled()
  })

  // Regressão: o padrão inline de `loadMembers` era uma função nova por render, entrava
  // nas dependências do efeito e repetia GET /users enquanto a página ficasse aberta.
  it('sem a prop loadMembers busca os colaboradores uma única vez', async () => {
    const listTeamMembers = vi.spyOn(approvalService, 'listTeamMembers')
      .mockResolvedValue([{ id: 'carlos', name: 'Carlos Souza' }])
    try {
      renderWithAuth(<ApprovalQueuePage service={makeService()} />)

      await screen.findByText('Saída de Cidade a')
      await screen.findAllByText('Carlos Souza')
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 200)) })

      expect(listTeamMembers).toHaveBeenCalledTimes(1)
    } finally {
      listTeamMembers.mockRestore()
    }
  })
})
