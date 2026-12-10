import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { describe, expect, it, vi } from 'vitest'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import { ApiError } from '../../auth/services/auth-errors'
import type { PaymentService } from '../payment-service'
import type { Page, PaymentBatch, TripPayment } from '../types'
import { PaymentsQueuePage } from './PaymentsQueuePage'

type Service = Pick<PaymentService, 'listTrips' | 'createBatch'>

function trip(id: string, overrides: Partial<TripPayment> = {}): TripPayment {
  return {
    tripId: id, ownerId: 'colab-1', ownerName: 'Carlos Souza', originCity: `Cidade ${id}`, total: '100.00',
    approvedAt: '2026-11-10T12:00:00Z', approvedByName: 'Gestor Ana', paymentStatus: 'pendente', batchId: null, batchStatus: null,
    paidAt: null, paymentReference: null, paidByName: null, failureReason: null, ...overrides,
  }
}

function pageOf(items: TripPayment[], overrides: Partial<Page<TripPayment>> = {}): Page<TripPayment> {
  return { items, page: 1, pageSize: 20, total: items.length, ...overrides }
}

function batchOf(ids: string[], overrides: Partial<PaymentBatch> = {}): PaymentBatch {
  return {
    id: 'lote-1', status: 'em_lote', createdByName: 'Financeiro Fabi', createdAt: '2026-12-09T23:17:38Z', total: '300.00',
    paidAt: null, paymentReference: null, paidByName: null, failedAt: null, failureReason: null,
    trips: ids.map((id) => ({ tripId: id, ownerId: 'colab-1', ownerName: 'Carlos Souza', originCity: `Cidade ${id}`, amount: '100.00', approvedAt: null, paymentStatus: 'em_lote' as const })),
    ...overrides,
  }
}

const defaultItems = [
  trip('a'),
  trip('b', { ownerName: 'Beatriz Lima', total: '250.50' }),
  trip('c', { paymentStatus: 'falhou', failureReason: 'Banco recusou a chave PIX', total: '80.00' }),
]

function makeService(overrides: Partial<Service> = {}): Service {
  return {
    listTrips: vi.fn().mockResolvedValue(pageOf(defaultItems)),
    createBatch: vi.fn().mockResolvedValue(batchOf(['a', 'b'], { total: '350.50' })),
    ...overrides,
  }
}

function renderQueue(service: Service, role: 'financeiro' | 'admin' = 'financeiro', userId = 'fin-1') {
  return renderWithAuth(<PaymentsQueuePage service={service} />, role, { user: { id: userId } })
}

const checkboxFor = (name: RegExp) => screen.getByRole('checkbox', { name })

async function audit() {
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
}

describe('/app/financeiro/pagamentos', () => {
  it('abre na situação Pendente e mostra colaborador, viagem, aprovação, valor e situação', async () => {
    const service = makeService()
    renderQueue(service)

    expect(await screen.findByText('Saída de Cidade a')).toBeInTheDocument()
    expect(service.listTrips).toHaveBeenCalledWith({ paymentStatus: 'pendente', page: 1, pageSize: 20 })
    expect(screen.getByRole('heading', { level: 1, name: 'Pagamentos' })).toBeInTheDocument()
    expect(screen.getByLabelText('Situação do pagamento')).toHaveValue('pendente')

    const table = screen.getByRole('table', { name: 'Viagens aprovadas e a situação do pagamento' })
    expect(within(table).getAllByText('Carlos Souza')).toHaveLength(2)
    expect(within(table).getByText('Beatriz Lima')).toBeInTheDocument()
    expect(within(table).getAllByText(/^10\/11\/2026,? 09:00$/)).not.toHaveLength(0)
    expect(within(table).getAllByText('Por Gestor Ana')).not.toHaveLength(0)
    expect(within(table).getByText('R$ 250,50')).toBeInTheDocument()
    expect(within(table).getAllByText('Pendente', { selector: '.status-badge' })).toHaveLength(2)
    expect(within(table).getByText('Motivo: Banco recusou a chave PIX')).toBeInTheDocument()
  })

  it('só oferece caixa de seleção nas linhas pendentes ou que falharam e mostra paga e em lote', async () => {
    const items = [
      trip('a'),
      trip('b', { paymentStatus: 'em_lote', batchId: 'lote-9', batchStatus: 'em_lote' }),
      trip('c', {
        paymentStatus: 'paga', batchId: 'lote-8', batchStatus: 'paga', paymentReference: 'PIX-0042', paidAt: '2026-12-09T17:30:00Z', paidByName: 'Financeiro Fabi',
      }),
      trip('d', { paymentStatus: 'falhou', failureReason: 'Conta encerrada' }),
    ]
    renderQueue(makeService({ listTrips: vi.fn().mockResolvedValue(pageOf(items)) }))

    await screen.findByText('Saída de Cidade a')
    expect(checkboxFor(/saindo de Cidade a/)).toBeEnabled()
    expect(checkboxFor(/saindo de Cidade d/)).toBeEnabled()
    expect(screen.queryByRole('checkbox', { name: /saindo de Cidade b/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /saindo de Cidade c/ })).not.toBeInTheDocument()

    expect(screen.getByText('Referência: PIX-0042')).toBeInTheDocument()
    expect(screen.getByText(/^Paga em 09\/12\/2026,? 14:30$/)).toBeInTheDocument()
    expect(screen.getByText('Motivo: Conta encerrada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Abrir o lote da viagem de Carlos Souza saindo de Cidade b/ })).toHaveAttribute('href', '/app/financeiro/lotes?lote=lote-9')
    expect(screen.getByRole('link', { name: /Ver o lote da viagem de Carlos Souza saindo de Cidade c/ })).toHaveAttribute('href', '/app/financeiro/lotes?lote=lote-8')
  })

  it('seleciona pendentes, confere o total e cria o lote com os ids escolhidos', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    expect(screen.getByText('Selecione até 100 viagens pendentes ou com falha.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Criar lote' })).toBeDisabled()

    await user.click(checkboxFor(/saindo de Cidade a/))
    await user.click(checkboxFor(/saindo de Cidade b/))
    expect(screen.getByText(/2 viagens selecionadas · R\$ 350,50/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Criar lote' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Criar lote de pagamento?' })
    expect(dialog).toHaveFocus()
    expect(dialog).toHaveTextContent('2 viagens, num total de R$ 350,50')
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar criação do lote' }))

    await waitFor(() => expect(service.createBatch).toHaveBeenCalledWith(['a', 'b']))
    expect(service.createBatch).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await screen.findByText(/Lote criado com 2 viagens · R\$ 350,50\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver o lote' })).toHaveAttribute('href', '/app/financeiro/lotes?lote=lote-1')
    await waitFor(() => expect(service.listTrips).toHaveBeenCalledTimes(2))
    expect(screen.getByText('Selecione até 100 viagens pendentes ou com falha.')).toBeInTheDocument()
  })

  it('desabilita a viagem do próprio financeiro e explica o motivo', async () => {
    const items = [trip('a', { ownerId: 'fin-1', ownerName: 'Fabi Financeiro' }), trip('b')]
    renderQueue(makeService({ listTrips: vi.fn().mockResolvedValue(pageOf(items)) }))

    await screen.findByText('Saída de Cidade a')
    const own = checkboxFor(/saindo de Cidade a/)
    expect(own).toBeDisabled()
    const note = screen.getByText(/Esta viagem é sua/)
    expect(note).toBeVisible()
    expect(own).toHaveAccessibleDescription(note.textContent ?? '')
    expect(checkboxFor(/saindo de Cidade b/)).toBeEnabled()

    // O "selecionar a página" também deixa a viagem própria de fora.
    const user = userEvent.setup()
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar as viagens pendentes ou com falha desta página' }))
    expect(screen.getByText(/^1 viagem selecionada · R\$ 100,00$/)).toBeInTheDocument()
    expect(own).not.toBeChecked()
  })

  it('seleciona toda a página de uma vez e respeita o limite de 100 viagens', async () => {
    const many = Array.from({ length: 105 }, (_, index) => trip(`t${index}`))
    const user = userEvent.setup()
    renderQueue(makeService({ listTrips: vi.fn().mockResolvedValue(pageOf(many, { total: 105 })) }))

    await screen.findByText('Saída de Cidade t0')
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar as viagens pendentes ou com falha desta página' }))

    expect(screen.getByText(/100 viagens selecionadas · R\$ 10\.000,00 · limite de 100 atingido/)).toBeInTheDocument()
    expect(checkboxFor(/saindo de Cidade t104/)).toBeDisabled()
    expect(checkboxFor(/saindo de Cidade t0/)).toBeEnabled()
  })

  it('a seleção sobrevive à troca de página', async () => {
    const pageTwo = [trip('p2a', { total: '50.00' })]
    const listTrips = vi.fn(async ({ page = 1 }: { page?: number }) =>
      page === 1 ? pageOf(defaultItems, { total: 25 }) : pageOf(pageTwo, { page: 2, total: 25 }))
    const service = makeService({ listTrips })
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument()
    await user.click(checkboxFor(/saindo de Cidade a/))
    await user.click(screen.getByRole('button', { name: 'Próxima' }))

    await screen.findByText('Saída de Cidade p2a')
    expect(listTrips).toHaveBeenLastCalledWith({ paymentStatus: 'pendente', page: 2, pageSize: 20 })
    expect(screen.getByText(/^1 viagem selecionada · R\$ 100,00$/)).toBeInTheDocument()
    await user.click(checkboxFor(/saindo de Cidade p2a/))
    expect(screen.getByText(/^2 viagens selecionadas · R\$ 150,00$/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Anterior' }))
    await screen.findByText('Saída de Cidade a')
    expect(checkboxFor(/saindo de Cidade a/)).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Criar lote' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar criação do lote' }))
    await waitFor(() => expect(service.createBatch).toHaveBeenCalledWith(['a', 'p2a']))
  })

  it('troca o filtro de situação e volta para a primeira página', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.selectOptions(screen.getByLabelText('Situação do pagamento'), 'paga')
    await waitFor(() => expect(service.listTrips).toHaveBeenLastCalledWith({ paymentStatus: 'paga', page: 1, pageSize: 20 }))

    await user.selectOptions(screen.getByLabelText('Situação do pagamento'), '')
    await waitFor(() => expect(service.listTrips).toHaveBeenLastCalledWith({ page: 1, pageSize: 20 }))
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Todas', 'Pendente', 'Em lote', 'Paga', 'Falhou'])
  })

  it('mostra 409 de viagem indisponível no diálogo, tira a viagem da seleção e recarrega a fila', async () => {
    const service = makeService({
      createBatch: vi.fn().mockRejectedValue(new ApiError('Viagens indisponíveis para pagamento: b', 409)),
    })
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(checkboxFor(/saindo de Cidade a/))
    await user.click(checkboxFor(/saindo de Cidade b/))
    await user.click(screen.getByRole('button', { name: 'Criar lote' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar criação do lote' }))

    const dialog = await screen.findByRole('alertdialog')
    expect(await within(dialog).findByText(/Estas viagens não estão mais disponíveis para pagamento: Beatriz Lima · Saída de Cidade b\./)).toBeInTheDocument()
    expect(within(dialog).getByText(/A fila foi atualizada/)).toBeInTheDocument()
    expect(service.createBatch).toHaveBeenCalledWith(['a', 'b'])
    await waitFor(() => expect(service.listTrips).toHaveBeenCalledTimes(2))
    expect(dialog).toHaveTextContent('1 viagem, num total de R$ 100,00')
    expect(screen.queryByText(/Lote criado/)).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(checkboxFor(/saindo de Cidade a/)).toBeChecked()
    expect(checkboxFor(/saindo de Cidade b/)).not.toBeChecked()
  })

  it('mostra a mensagem da API quando o 409 não aponta viagens conhecidas', async () => {
    const service = makeService({ createBatch: vi.fn().mockRejectedValue(new ApiError('Viagens indisponíveis para pagamento', 409)) })
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(checkboxFor(/saindo de Cidade a/))
    await user.click(screen.getByRole('button', { name: 'Criar lote' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar criação do lote' }))

    expect(await screen.findByText(/^Viagens indisponíveis para pagamento\. Elas podem já estar em outro lote/)).toBeInTheDocument()
    expect(checkboxFor(/saindo de Cidade a/)).toBeChecked()
  })

  it.each([
    [403, 'Quem paga não paga o próprio reembolso'],
    [503, 'Trilha de auditoria indisponível; nada foi alterado'],
  ])('mostra o %i da API dentro do diálogo e mantém a seleção', async (status, message) => {
    const service = makeService({ createBatch: vi.fn().mockRejectedValue(new ApiError(message, status)) })
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(checkboxFor(/saindo de Cidade a/))
    await user.click(screen.getByRole('button', { name: 'Criar lote' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar criação do lote' }))

    const dialog = await screen.findByRole('alertdialog')
    expect(await within(dialog).findByText(message)).toBeInTheDocument()
    expect(service.listTrips).toHaveBeenCalledTimes(1)
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(checkboxFor(/saindo de Cidade a/)).toBeChecked()
  })

  it('Esc fecha o diálogo e devolve o foco ao botão; durante o envio Esc não fecha', async () => {
    let finish: (batch: PaymentBatch) => void = () => undefined
    const service = makeService({ createBatch: vi.fn(() => new Promise<PaymentBatch>((resolve) => { finish = resolve })) })
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(checkboxFor(/saindo de Cidade a/))
    const trigger = screen.getByRole('button', { name: 'Criar lote' })
    await user.click(trigger)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Confirmar criação do lote' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await act(async () => { finish(batchOf(['a'])) })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })

  it('mostra o carregamento, o estado vazio e o erro da API', async () => {
    const pending = renderQueue(makeService({ listTrips: vi.fn(() => new Promise<Page<TripPayment>>(() => undefined)) }))
    expect(await screen.findByText('Carregando as viagens…')).toBeInTheDocument()
    pending.unmount()

    const empty = renderQueue(makeService({ listTrips: vi.fn().mockResolvedValue(pageOf([])) }))
    expect(await screen.findByText('Nenhuma viagem com essa situação')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Criar lote' })).toBeDisabled()
    empty.unmount()

    renderQueue(makeService({ listTrips: vi.fn().mockRejectedValue(new ApiError('Apenas o financeiro acessa pagamentos', 403)) }))
    expect(await screen.findByText('Apenas o financeiro acessa pagamentos')).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma viagem com essa situação')).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('volta para a última página que existe quando criar o lote esvazia a atual', async () => {
    let created = false
    const listTrips = vi.fn(async ({ page = 1 }: { page?: number }) => {
      if (page === 1) return pageOf(defaultItems, { total: created ? 20 : 21 })
      return created ? pageOf([], { page: 2, total: 20 }) : pageOf([trip('p2a')], { page: 2, total: 21 })
    })
    const service = makeService({
      listTrips,
      createBatch: vi.fn(async () => { created = true; return batchOf(['p2a']) }),
    })
    const user = userEvent.setup()
    renderQueue(service)

    await screen.findByText('Saída de Cidade a')
    await user.click(screen.getByRole('button', { name: 'Próxima' }))
    await user.click(await screen.findByRole('checkbox', { name: /saindo de Cidade p2a/ }))
    await user.click(screen.getByRole('button', { name: 'Criar lote' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar criação do lote' }))

    await screen.findByText(/Lote criado com 1 viagem/)
    await waitFor(() => expect(listTrips).toHaveBeenLastCalledWith({ paymentStatus: 'pendente', page: 1, pageSize: 20 }))
    expect(await screen.findByText('Saída de Cidade a')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Paginação das viagens' })).not.toBeInTheDocument()
  })

  it('passa na auditoria de acessibilidade, com o diálogo aberto também', async () => {
    const items = [trip('a', { ownerId: 'fin-1' }), ...defaultItems.slice(1), trip('d', { paymentStatus: 'em_lote', batchId: 'lote-9' })]
    const user = userEvent.setup()
    renderQueue(makeService({ listTrips: vi.fn().mockResolvedValue(pageOf(items)) }))

    await screen.findByText('Saída de Cidade b')
    await audit()
    await user.click(checkboxFor(/saindo de Cidade b/))
    await user.click(screen.getByRole('button', { name: 'Criar lote' }))
    await screen.findByRole('alertdialog')
    await audit()
  })
})

describe('/app/admin/pagamentos', () => {
  it('abre em Todas, sem caixa de seleção, sem barra e sem botões de ação, com a nota de leitura', async () => {
    const items = [...defaultItems, trip('d', { paymentStatus: 'em_lote', batchId: 'lote-9' })]
    const service = makeService({ listTrips: vi.fn().mockResolvedValue(pageOf(items)) })
    renderQueue(service, 'admin', 'admin-1')

    await screen.findByText('Saída de Cidade a')
    expect(service.listTrips).toHaveBeenCalledWith({ page: 1, pageSize: 20 })
    expect(screen.getByLabelText('Situação do pagamento')).toHaveValue('')
    expect(screen.getByText('Somente leitura: quem cria lote e registra o pagamento é o financeiro.')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Criar lote|Limpar seleção/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Criação de lote' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Esta viagem é sua/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Abrir o lote da viagem de Carlos Souza saindo de Cidade d/ })).toHaveAttribute('href', '/app/admin/lotes?lote=lote-9')
    await audit()
  })
})
