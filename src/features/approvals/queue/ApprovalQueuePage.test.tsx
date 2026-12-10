import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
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
    expenseCount: 2, total: '300.00', compliant: true, noncomplianceReason: null, submittedAt: null, risk: null, ...overrides,
  }
}

function pageOf(items: QueueTrip[], overrides: Partial<QueuePage> = {}): QueuePage {
  return { items, page: 1, pageSize: 20, total: items.length, ...overrides }
}

const riskOf = { requiresReview: true, expensesToReview: 1, correctedExpenses: 1, alertCount: 2 }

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

async function audit() {
  // jsdom não calcula layout/contraste: as cores são conferidas à parte (accessibility.test.tsx).
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
}

describe('/app/admin/aprovacoes/fila', () => {
  it('mostra a fila com colaborador, total e aptidão; não deixa selecionar viagem não apta ao lote', async () => {
    renderQueue(makeService())

    expect(await screen.findByText('Saída de Cidade a')).toBeInTheDocument()
    expect(await screen.findAllByText('Carlos Souza')).not.toHaveLength(0)
    expect(screen.getByText('Beatriz Lima')).toBeInTheDocument()
    expect(screen.getByText('R$ 450,00')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Aptidão' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Política' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Apta ao lote')).toHaveLength(2)
    expect(screen.getByText('Não apta ao lote')).toBeInTheDocument()
    expect(screen.queryByText('Fora da política')).not.toBeInTheDocument()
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
    expect(skipped).toHaveTextContent('Não apta à aprovação em lote')
    expect(skipped).not.toHaveTextContent('fora da política')
    expect(skipped).toHaveTextContent('Há despesa com alerta')

    await user.click(within(result).getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(service.listQueue).toHaveBeenCalledTimes(2))
    expect(screen.getByText('Selecione até 50 viagens aptas ao lote.')).toBeInTheDocument()
  })

  it('seleciona todas as conformes da página de uma vez', async () => {
    const user = userEvent.setup()
    renderQueue(makeService())

    await screen.findByText('Saída de Cidade a')
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar as viagens aptas ao lote desta página' }))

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
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar as viagens aptas ao lote desta página' }))

    expect(screen.getByText(/50 viagens selecionadas.*limite de 50 atingido/)).toBeInTheDocument()
    expect(checkboxFor(/saindo de Cidade t54/)).toBeDisabled()
    expect(checkboxFor(/saindo de Cidade t0/)).toBeEnabled()
  })

  it('pede somente as aptas ao lote ao serviço quando o filtro é ligado', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(screen.getByRole('checkbox', { name: 'Somente aptas ao lote' }))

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

  it('mostra o risco na linha: selo, resumo, motivo da API e link direto para as despesas pendentes', async () => {
    const user = userEvent.setup()
    renderQueue(makeService({
      listQueue: vi.fn().mockResolvedValue(pageOf([
        queueTrip('a'),
        queueTrip('r', { compliant: false, noncomplianceReason: 'Há despesa com correção manual do colaborador', risk: riskOf, total: '1500.00' }),
      ])),
    }))

    await screen.findByText('Saída de Cidade r')
    await screen.findAllByText('Carlos Souza')
    const row = screen.getByText('Saída de Cidade r').closest('tr') as HTMLElement
    expect(within(row).getByText('Alerta de risco')).toBeInTheDocument()
    expect(within(row).getByText('2 alertas de risco · 1 despesa corrigida')).toBeInTheDocument()
    expect(within(row).getByText('Não apta ao lote')).toBeInTheDocument()
    expect(within(row).getByText('Há despesa com correção manual do colaborador')).toBeInTheDocument()
    const link = within(row).getByRole('link', { name: /Revisar despesas da viagem de Carlos Souza saindo de Cidade r/ })
    expect(link).toHaveAttribute('href', '/app/admin/aprovacoes/r#despesas-pendentes')
    expect(within(row).getByRole('checkbox')).toBeDisabled()

    // Viagem sem risco: sem selo e com o link de sempre, sem âncora.
    const clean = screen.getByText('Saída de Cidade a').closest('tr') as HTMLElement
    expect(within(clean).queryByText('Alerta de risco')).not.toBeInTheDocument()
    expect(within(clean).getByRole('link', { name: /^Revisar a viagem/ })).toHaveAttribute('href', '/app/admin/aprovacoes/a')

    // A seleção em lote não alcança a viagem com risco nem pelo "selecionar todas".
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar as viagens aptas ao lote desta página' }))
    expect(screen.getByText(/1 viagem selecionada/)).toBeInTheDocument()
  })

  it('avisa que viagem com correção ou alerta não entra no lote', async () => {
    renderQueue(makeService())

    expect(await screen.findByText(/Viagens com correção do colaborador ou alerta de risco não entram no lote: revise as despesas e aprove a viagem individualmente\./)).toBeInTheDocument()
  })

  it('mostra o motivo antifraude da API sem chamar de "fora da política"', async () => {
    renderQueue(makeService({
      listQueue: vi.fn().mockResolvedValue(pageOf([
        queueTrip('x', { compliant: false, noncomplianceReason: 'Há despesa com alerta antifraude' }),
        queueTrip('y', { compliant: false, noncomplianceReason: 'Há despesa aguardando decisão explícita do gestor' }),
        queueTrip('z', { compliant: false, noncomplianceReason: null }),
      ])),
    }))

    await screen.findByText('Saída de Cidade x')
    expect(screen.getByText('Há despesa com alerta antifraude')).toBeInTheDocument()
    expect(screen.getByText('Há despesa aguardando decisão explícita do gestor')).toBeInTheDocument()
    expect(screen.getByText('Motivo não informado')).toBeInTheDocument()
    expect(screen.getAllByText('Não apta ao lote')).toHaveLength(3)
    expect(screen.queryByText('Fora da política')).not.toBeInTheDocument()
    expect(screen.queryByText('Alerta de risco')).not.toBeInTheDocument()
  })

  it('o diálogo de confirmação fala em viagens que não estiverem aptas', async () => {
    const user = userEvent.setup()
    renderQueue(makeService())

    await screen.findByText('Saída de Cidade a')
    await user.click(checkboxFor(/saindo de Cidade a/))
    await user.click(screen.getByRole('button', { name: 'Aprovar selecionadas' }))

    const confirm = screen.getByRole('alertdialog')
    expect(confirm).toHaveTextContent('as viagens que não estiverem aptas serão ignoradas')
    expect(confirm).not.toHaveTextContent('a política não permitir')
  })

  it('no resultado do lote cada ignorada mostra a viagem, o rótulo, o motivo da API e um link para revisar', async () => {
    const user = userEvent.setup()
    const service = makeService({
      listQueue: vi.fn().mockResolvedValue(pageOf([
        queueTrip('a'),
        queueTrip('r', { compliant: false, noncomplianceReason: 'Há despesa com correção manual do colaborador', risk: riskOf }),
      ])),
      approveBatch: vi.fn().mockResolvedValue({
        batchId: 'batch-2',
        approved: [],
        skipped: [
          { tripId: 'r', code: 'nao_conforme', reason: 'Há despesa com correção manual do colaborador' },
          { tripId: 'a', code: 'fora_da_fila', reason: 'Viagem já decidida' },
          { tripId: 'sumiu', code: 'nao_encontrada', reason: '' },
        ],
      }),
    })
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(checkboxFor(/saindo de Cidade a/))
    await user.click(screen.getByRole('button', { name: 'Aprovar selecionadas' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar aprovação' }))

    const result = await screen.findByRole('dialog', { name: 'Resultado da aprovação em lote' })
    await screen.findAllByText('Carlos Souza')
    expect(within(result).getByText('0 viagens aprovadas · 3 ignoradas.')).toBeInTheDocument()
    const items = within(within(result).getByRole('list', { name: 'Viagens ignoradas' })).getAllByRole('listitem')
    expect(items).toHaveLength(3)

    expect(items[0]).toHaveTextContent('Carlos Souza · Saída de Cidade r')
    expect(items[0]).toHaveTextContent('Não apta à aprovação em lote')
    expect(items[0]).toHaveTextContent('Há despesa com correção manual do colaborador')
    expect(within(items[0]).getByRole('link', { name: /^Revisar/ })).toHaveAttribute('href', '/app/admin/aprovacoes/r#despesas-pendentes')

    expect(items[1]).toHaveTextContent('A viagem já foi decidida ou saiu da fila')
    expect(items[1]).toHaveTextContent('Viagem já decidida')
    expect(within(items[1]).getByRole('link', { name: /^Revisar/ })).toHaveAttribute('href', '/app/admin/aprovacoes/a')

    // Sem motivo da API, o resultado não deixa o espaço vazio.
    expect(items[2]).toHaveTextContent('Viagem não encontrada')
    expect(items[2]).toHaveTextContent('Motivo não informado')

    await audit()
  })

  it('a fila com viagem de risco passa na auditoria axe', async () => {
    renderQueue(makeService({
      listQueue: vi.fn().mockResolvedValue(pageOf([
        queueTrip('a'),
        queueTrip('r', { compliant: false, noncomplianceReason: 'Há despesa com correção manual do colaborador', risk: riskOf }),
      ])),
    }))

    await screen.findByText('Saída de Cidade r')
    await audit()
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
