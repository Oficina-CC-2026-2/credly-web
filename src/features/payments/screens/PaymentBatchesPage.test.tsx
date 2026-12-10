import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import { ApiError } from '../../auth/services/auth-errors'
import type { PaymentService } from '../payment-service'
import type { Page, PaymentBatch, PaymentBatchTrip } from '../types'
import { PaymentBatchesPage } from './PaymentBatchesPage'

type Service = Pick<PaymentService, 'listBatches' | 'getBatch' | 'markPaid' | 'markFailed'>

function batchTrip(id: string, name: string, amount: string, overrides: Partial<PaymentBatchTrip> = {}): PaymentBatchTrip {
  return { tripId: id, ownerId: `owner-${id}`, ownerName: name, originCity: `Cidade ${id}`, amount, approvedAt: null, paymentStatus: 'em_lote', ...overrides }
}

function batch(id: string, overrides: Partial<PaymentBatch> = {}): PaymentBatch {
  return {
    id, status: 'em_lote', createdByName: 'Financeiro Fabi', createdAt: '2026-12-09T23:17:38Z', total: '300.00',
    paidAt: null, paymentReference: null, paidByName: null, failedAt: null, failureReason: null,
    trips: [batchTrip('a', 'Carlos Souza', '100.00'), batchTrip('b', 'Beatriz Lima', '200.00')],
    ...overrides,
  }
}

const waiting = batch('b1')
const paid = batch('b2', {
  status: 'paga', createdAt: '2026-12-08T12:00:00Z', total: '150.50', paidAt: '2026-12-09T17:30:00Z', paymentReference: 'PIX-E2E-00042', paidByName: 'Financeiro Fabi',
  trips: [batchTrip('c', 'Dora Alves', '150.50', { paymentStatus: 'paga' })],
})
const failed = batch('b3', {
  status: 'falhou', createdAt: '2026-12-07T12:00:00Z', total: '80.00', failedAt: '2026-12-07T15:00:00Z', failureReason: 'Banco rejeitou a chave PIX',
  trips: [batchTrip('d', 'Eva Costa', '80.00', { paymentStatus: 'falhou' })],
})
const allBatches = [waiting, paid, failed]

function pageOf(items: PaymentBatch[], overrides: Partial<Page<PaymentBatch>> = {}): Page<PaymentBatch> {
  return { items, page: 1, pageSize: 20, total: items.length, ...overrides }
}

function makeService(overrides: Partial<Service> = {}): Service {
  return {
    listBatches: vi.fn().mockResolvedValue(pageOf(allBatches)),
    getBatch: vi.fn(async (id: string) => {
      const found = allBatches.find((item) => item.id === id)
      if (!found) throw new ApiError('Lote de pagamento não encontrado', 404)
      return found
    }),
    markPaid: vi.fn().mockResolvedValue({ ...waiting, status: 'paga', paidAt: '2026-12-09T17:30:00Z', paymentReference: 'PIX-1', paidByName: 'Financeiro Fabi' }),
    markFailed: vi.fn().mockResolvedValue({ ...waiting, status: 'falhou', failedAt: '2026-12-09T18:00:00Z', failureReason: 'Conta recusada' }),
    ...overrides,
  }
}

function renderBatches(service: Service, role: 'financeiro' | 'admin' = 'financeiro', route = '/app/financeiro/lotes') {
  return renderWithAuth(<PaymentBatchesPage service={service} />, role, { route })
}

async function audit() {
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
}

const openWaiting = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByText('Aguardando pagamento', { selector: '.status-badge' })
  const row = screen.getAllByRole('row')[1]
  await user.click(within(row).getByRole('button', { name: /Ver lote/ }))
  return screen.findByRole('dialog', { name: 'Lote de pagamento' })
}

afterEach(() => { vi.useRealTimers() })

describe('/app/financeiro/lotes', () => {
  it('lista os lotes com criador, nº de viagens, total, situação e dados do pagamento ou da falha', async () => {
    const service = makeService()
    renderBatches(service)

    const table = await screen.findByRole('table', { name: /Lotes de pagamento/ })
    expect(service.listBatches).toHaveBeenCalledWith({ page: 1, pageSize: 20 })
    expect(screen.getByRole('heading', { level: 1, name: 'Lotes de pagamento' })).toBeInTheDocument()
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(3)

    expect(rows[0]).toHaveTextContent(/09\/12\/2026,? 20:17/)
    expect(rows[0]).toHaveTextContent('Por Financeiro Fabi')
    expect(rows[0]).toHaveTextContent('R$ 300,00')
    expect(within(rows[0]).getAllByRole('cell')[1]).toHaveTextContent('2')
    expect(rows[0]).toHaveTextContent('Aguardando pagamento')

    expect(rows[1]).toHaveTextContent('Pago')
    expect(rows[1]).toHaveTextContent('Referência: PIX-E2E-00042')
    expect(rows[1]).toHaveTextContent(/Pago em 09\/12\/2026,? 14:30/)

    expect(rows[2]).toHaveTextContent('Falhou')
    expect(rows[2]).toHaveTextContent('Motivo: Banco rejeitou a chave PIX')
  })

  it('filtra por situação do lote e volta para a primeira página', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderBatches(service)

    await screen.findByRole('table', { name: /Lotes de pagamento/ })
    const filter = screen.getByLabelText('Situação do lote')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Todos', 'Aguardando pagamento', 'Pago', 'Falhou'])

    await user.selectOptions(filter, 'Aguardando pagamento')
    await waitFor(() => expect(service.listBatches).toHaveBeenLastCalledWith({ status: 'em_lote', page: 1, pageSize: 20 }))
    await user.selectOptions(filter, 'Pago')
    await waitFor(() => expect(service.listBatches).toHaveBeenLastCalledWith({ status: 'paga', page: 1, pageSize: 20 }))
    await user.selectOptions(filter, 'Falhou')
    await waitFor(() => expect(service.listBatches).toHaveBeenLastCalledWith({ status: 'falhou', page: 1, pageSize: 20 }))
    await user.selectOptions(filter, 'Todos')
    await waitFor(() => expect(service.listBatches).toHaveBeenLastCalledWith({ page: 1, pageSize: 20 }))
  })

  it('pagina a lista', async () => {
    const service = makeService({ listBatches: vi.fn().mockResolvedValue(pageOf(allBatches, { total: 45 })) })
    const user = userEvent.setup()
    renderBatches(service)

    await screen.findByText('Página 1 de 3')
    await user.click(screen.getByRole('button', { name: 'Próxima' }))
    await waitFor(() => expect(service.listBatches).toHaveBeenLastCalledWith({ page: 2, pageSize: 20 }))
  })

  it('"Ver lote" abre o detalhe com as viagens e devolve o foco ao fechar', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderBatches(service)

    const dialog = await openWaiting(user)
    expect(service.getBatch).toHaveBeenCalledWith('b1')
    const table = await within(dialog).findByRole('table', { name: 'Viagens do lote' })
    expect(within(table).getByText('Carlos Souza')).toBeInTheDocument()
    expect(within(table).getByText('Saída de Cidade b')).toBeInTheDocument()
    expect(within(table).getByText('R$ 200,00')).toBeInTheDocument()
    expect(within(table).getAllByText('Em lote', { selector: '.status-badge' })).toHaveLength(2)
    expect(dialog).toHaveTextContent('Criado por')
    expect(dialog).toHaveTextContent('Financeiro Fabi')
    expect(dialog).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Lote de pagamento' })).not.toBeInTheDocument()
    expect(within(screen.getAllByRole('row')[1]).getByRole('button', { name: /Ver lote/ })).toHaveFocus()
  })

  it('mostra no detalhe quem pagou, quando e a referência, ou o motivo da falha', async () => {
    const user = userEvent.setup()
    renderBatches(makeService())

    await screen.findByRole('table', { name: /Lotes de pagamento/ })
    await user.click(within(screen.getAllByRole('row')[2]).getByRole('button', { name: /Ver lote/ }))
    let dialog = await screen.findByRole('dialog', { name: 'Lote de pagamento' })
    expect(await within(dialog).findByText('PIX-E2E-00042')).toBeInTheDocument()
    expect(within(dialog).getByText('Pago por').nextElementSibling).toHaveTextContent('Financeiro Fabi')
    expect(within(dialog).getByText('Pago em').nextElementSibling).toHaveTextContent(/09\/12\/2026,? 14:30/)
    expect(within(dialog).queryByRole('button', { name: /Marcar como pago|Registrar falha/ })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }))

    await user.click(within(screen.getAllByRole('row')[3]).getByRole('button', { name: /Ver lote/ }))
    dialog = await screen.findByRole('dialog', { name: 'Lote de pagamento' })
    expect(await within(dialog).findByText('Banco rejeitou a chave PIX')).toBeInTheDocument()
    expect(within(dialog).getByText('Falha registrada em').nextElementSibling).toHaveTextContent(/07\/12\/2026,? 12:00/)
    expect(within(dialog).queryByRole('button', { name: /Marcar como pago|Registrar falha/ })).not.toBeInTheDocument()
  })

  it('abre o detalhe do lote indicado em ?lote=ID, mesmo que ele não esteja na página da lista', async () => {
    const service = makeService({ listBatches: vi.fn().mockResolvedValue(pageOf([paid])) })
    renderBatches(service, 'financeiro', '/app/financeiro/lotes?lote=b1')

    const dialog = await screen.findByRole('dialog', { name: 'Lote de pagamento' })
    expect(await within(dialog).findByText('Carlos Souza')).toBeInTheDocument()
    expect(service.getBatch).toHaveBeenCalledWith('b1')
    expect(within(dialog).getByRole('button', { name: 'Marcar como pago' })).toBeInTheDocument()
  })

  it('mostra a mensagem quando o lote de ?lote=ID não existe', async () => {
    renderBatches(makeService(), 'financeiro', '/app/financeiro/lotes?lote=inexistente')

    const dialog = await screen.findByRole('dialog', { name: 'Lote de pagamento' })
    expect(await within(dialog).findByText('Lote de pagamento não encontrado')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /Marcar como pago/ })).not.toBeInTheDocument()
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  describe('marcar como pago', () => {
    it('exige a referência e converte a data de Brasília para o instante com fuso', async () => {
      const service = makeService()
      const user = userEvent.setup()
      renderBatches(service)

      const detail = await openWaiting(user)
      await user.click(await within(detail).findByRole('button', { name: 'Marcar como pago' }))
      const dialog = screen.getByRole('alertdialog', { name: 'Marcar lote como pago' })
      expect(dialog).toHaveFocus()
      expect(dialog).toHaveTextContent('2 viagens · total de R$ 300,00')

      await user.click(within(dialog).getByRole('button', { name: 'Confirmar pagamento' }))
      expect(await within(dialog).findByText('Informe a referência do pagamento.')).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Referência do pagamento')).toHaveFocus()
      expect(service.markPaid).not.toHaveBeenCalled()

      const reference = within(dialog).getByLabelText('Referência do pagamento')
      expect(reference).toHaveAttribute('maxLength', '200')
      await user.type(reference, '  PIX-1  ')
      expect(within(dialog).getByText(/^9\/200 caracteres/)).toBeInTheDocument()
      fireEvent.change(within(dialog).getByLabelText('Data e hora do pagamento (Brasília)'), { target: { value: '2026-12-09T14:30' } })
      await user.click(within(dialog).getByRole('button', { name: 'Confirmar pagamento' }))

      await waitFor(() => expect(service.markPaid).toHaveBeenCalledWith('b1', { reference: 'PIX-1', paidAt: '2026-12-09T14:30:00-03:00' }))
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })

    it('sugere agora em Brasília como data e hora e recusa um horário no futuro', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-09T20:30:00Z'))
      const service = makeService()
      const user = userEvent.setup()
      renderBatches(service)

      const detail = await openWaiting(user)
      await user.click(await within(detail).findByRole('button', { name: 'Marcar como pago' }))
      const dialog = screen.getByRole('alertdialog')
      const paidAt = within(dialog).getByLabelText('Data e hora do pagamento (Brasília)')
      expect(paidAt).toHaveValue('2026-12-09T17:30')
      expect(paidAt).toHaveAttribute('max', '2026-12-09T17:30')

      await user.type(within(dialog).getByLabelText('Referência do pagamento'), 'PIX-1')
      fireEvent.change(paidAt, { target: { value: '2026-12-09T17:31' } })
      await user.click(within(dialog).getByRole('button', { name: 'Confirmar pagamento' }))
      expect(await within(dialog).findByText('A data e a hora do pagamento não podem estar no futuro.')).toBeInTheDocument()
      expect(service.markPaid).not.toHaveBeenCalled()

      fireEvent.change(paidAt, { target: { value: '' } })
      await user.click(within(dialog).getByRole('button', { name: 'Confirmar pagamento' }))
      expect(await within(dialog).findByText('Informe a data e a hora do pagamento.')).toBeInTheDocument()

      fireEvent.change(paidAt, { target: { value: '2026-12-09T17:30' } })
      await user.click(within(dialog).getByRole('button', { name: 'Confirmar pagamento' }))
      await waitFor(() => expect(service.markPaid).toHaveBeenCalledWith('b1', { reference: 'PIX-1', paidAt: '2026-12-09T17:30:00-03:00' }))
    })

    it('mostra a mensagem, recarrega a lista e atualiza o detalhe para pago', async () => {
      const service = makeService()
      const user = userEvent.setup()
      renderBatches(service)

      const detail = await openWaiting(user)
      await user.click(await within(detail).findByRole('button', { name: 'Marcar como pago' }))
      const dialog = screen.getByRole('alertdialog')
      await user.type(within(dialog).getByLabelText('Referência do pagamento'), 'PIX-1')
      await user.click(within(dialog).getByRole('button', { name: 'Confirmar pagamento' }))

      expect(await within(detail).findByText(/Pagamento registrado\. As viagens do lote constam como pagas/)).toBeInTheDocument()
      await waitFor(() => expect(service.listBatches).toHaveBeenCalledTimes(2))
      expect(within(detail).getByText('PIX-1')).toBeInTheDocument()
      expect(within(detail).getByText('Pago', { selector: '.status-badge' })).toHaveTextContent('Lote: Pago')
      expect(within(detail).queryByRole('button', { name: /Marcar como pago|Registrar falha/ })).not.toBeInTheDocument()
    })

    it('409 de lote já finalizado mostra a mensagem da API, fecha o diálogo e recarrega lista e detalhe', async () => {
      const service = makeService({ markPaid: vi.fn().mockRejectedValue(new ApiError('Lote de pagamento já finalizado', 409)) })
      const user = userEvent.setup()
      renderBatches(service)

      const detail = await openWaiting(user)
      await user.click(await within(detail).findByRole('button', { name: 'Marcar como pago' }))
      const dialog = screen.getByRole('alertdialog')
      await user.type(within(dialog).getByLabelText('Referência do pagamento'), 'PIX-1')
      await user.click(within(dialog).getByRole('button', { name: 'Confirmar pagamento' }))

      expect(await within(detail).findByText('Lote de pagamento já finalizado')).toBeInTheDocument()
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      await waitFor(() => expect(service.listBatches).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(service.getBatch).toHaveBeenCalledTimes(2))
    })

    it.each([
      [403, 'Apenas o financeiro registra pagamento'],
      [503, 'Trilha de auditoria indisponível; nada foi alterado'],
    ])('mostra o %i da API dentro do diálogo e mantém o que foi digitado', async (status, message) => {
      const service = makeService({ markPaid: vi.fn().mockRejectedValue(new ApiError(message, status)) })
      const user = userEvent.setup()
      renderBatches(service)

      const detail = await openWaiting(user)
      await user.click(await within(detail).findByRole('button', { name: 'Marcar como pago' }))
      const dialog = screen.getByRole('alertdialog')
      await user.type(within(dialog).getByLabelText('Referência do pagamento'), 'PIX-1')
      await user.click(within(dialog).getByRole('button', { name: 'Confirmar pagamento' }))

      expect(await within(dialog).findByText(message)).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Referência do pagamento')).toHaveValue('PIX-1')
      expect(service.listBatches).toHaveBeenCalledTimes(1)
    })

    it('Esc fecha só o diálogo de pagamento e devolve o foco ao botão; durante o envio Esc não fecha', async () => {
      let finish: (value: PaymentBatch) => void = () => undefined
      const service = makeService({ markPaid: vi.fn(() => new Promise<PaymentBatch>((resolve) => { finish = resolve })) })
      const user = userEvent.setup()
      renderBatches(service)

      const detail = await openWaiting(user)
      const trigger = await within(detail).findByRole('button', { name: 'Marcar como pago' })
      await user.click(trigger)
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      expect(screen.getByRole('dialog', { name: 'Lote de pagamento' })).toBeInTheDocument()
      expect(trigger).toHaveFocus()

      await user.click(trigger)
      await user.type(screen.getByLabelText('Referência do pagamento'), 'PIX-1')
      await user.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
      await user.keyboard('{Escape}')
      expect(screen.getByRole('alertdialog')).toBeInTheDocument()
      await act(async () => { finish({ ...waiting, status: 'paga', paymentReference: 'PIX-1' }) })
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    })
  })

  describe('registrar falha', () => {
    it('exige o motivo, avisa que as viagens podem entrar em novo lote e envia o texto', async () => {
      const service = makeService()
      const user = userEvent.setup()
      renderBatches(service)

      const detail = await openWaiting(user)
      await user.click(await within(detail).findByRole('button', { name: 'Registrar falha' }))
      const dialog = screen.getByRole('alertdialog', { name: 'Registrar falha no pagamento' })
      expect(dialog).toHaveTextContent('voltam a poder entrar em um novo lote')
      expect(dialog).toHaveFocus()

      await user.click(within(dialog).getByRole('button', { name: 'Confirmar falha' }))
      expect(await within(dialog).findByText('Informe o motivo da falha.')).toBeInTheDocument()
      expect(service.markFailed).not.toHaveBeenCalled()

      const reason = within(dialog).getByLabelText('Motivo da falha')
      expect(reason).toHaveAttribute('maxLength', '500')
      await user.type(reason, ' Conta recusada ')
      expect(within(dialog).getByText('16/500 caracteres')).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Confirmar falha' }))

      await waitFor(() => expect(service.markFailed).toHaveBeenCalledWith('b1', 'Conta recusada'))
      expect(await within(detail).findByText(/Falha registrada\. As viagens do lote podem entrar em um novo lote/)).toBeInTheDocument()
      await waitFor(() => expect(service.listBatches).toHaveBeenCalledTimes(2))
      expect(within(detail).getByText('Conta recusada')).toBeInTheDocument()
      expect(within(detail).getByText('Falhou', { selector: '.status-badge' })).toHaveTextContent('Lote: Falhou')
    })

    it('mostra o erro da API dentro do diálogo', async () => {
      const service = makeService({ markFailed: vi.fn().mockRejectedValue(new ApiError('Trilha de auditoria indisponível; nada foi alterado', 503)) })
      const user = userEvent.setup()
      renderBatches(service)

      const detail = await openWaiting(user)
      await user.click(await within(detail).findByRole('button', { name: 'Registrar falha' }))
      const dialog = screen.getByRole('alertdialog')
      await user.type(within(dialog).getByLabelText('Motivo da falha'), 'Conta recusada')
      await user.click(within(dialog).getByRole('button', { name: 'Confirmar falha' }))

      expect(await within(dialog).findByText('Trilha de auditoria indisponível; nada foi alterado')).toBeInTheDocument()
      expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    })

    it('409 de lote já finalizado mostra a mensagem da API e recarrega', async () => {
      const service = makeService({ markFailed: vi.fn().mockRejectedValue(new ApiError('Lote de pagamento já finalizado', 409)) })
      const user = userEvent.setup()
      renderBatches(service)

      const detail = await openWaiting(user)
      await user.click(await within(detail).findByRole('button', { name: 'Registrar falha' }))
      await user.type(within(screen.getByRole('alertdialog')).getByLabelText('Motivo da falha'), 'Conta recusada')
      await user.click(screen.getByRole('button', { name: 'Confirmar falha' }))

      expect(await within(detail).findByText('Lote de pagamento já finalizado')).toBeInTheDocument()
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      await waitFor(() => expect(service.listBatches).toHaveBeenCalledTimes(2))
    })
  })

  it('mostra o carregamento, o estado vazio e o erro da API', async () => {
    const pending = renderBatches(makeService({ listBatches: vi.fn(() => new Promise<Page<PaymentBatch>>(() => undefined)) }))
    expect(await screen.findByText('Carregando os lotes…')).toBeInTheDocument()
    pending.unmount()

    const empty = renderBatches(makeService({ listBatches: vi.fn().mockResolvedValue(pageOf([])) }))
    expect(await screen.findByText('Nenhum lote de pagamento')).toBeInTheDocument()
    empty.unmount()

    renderBatches(makeService({ listBatches: vi.fn().mockRejectedValue(new ApiError('Tenant suspenso', 403)) }))
    expect(await screen.findByText('Tenant suspenso')).toBeInTheDocument()
    expect(screen.queryByText('Nenhum lote de pagamento')).not.toBeInTheDocument()
  })

  it('passa na auditoria de acessibilidade com o detalhe e com os diálogos de ação abertos', async () => {
    const user = userEvent.setup()
    renderBatches(makeService())

    await screen.findByRole('table', { name: /Lotes de pagamento/ })
    await audit()
    const detail = await openWaiting(user)
    await within(detail).findByRole('table', { name: 'Viagens do lote' })
    await audit()

    await user.click(within(detail).getByRole('button', { name: 'Marcar como pago' }))
    await screen.findByRole('alertdialog', { name: 'Marcar lote como pago' })
    await user.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    await screen.findByText('Informe a referência do pagamento.')
    await audit()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    await user.click(within(detail).getByRole('button', { name: 'Registrar falha' }))
    await screen.findByRole('alertdialog', { name: 'Registrar falha no pagamento' })
    await audit()
  })
})

describe('/app/admin/lotes', () => {
  it('é só leitura: mostra a nota, abre o detalhe e não oferece nenhuma ação', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderBatches(service, 'admin', '/app/admin/lotes')

    const detail = await openWaiting(user)
    expect(screen.getByText('Somente leitura: quem cria lote e registra o pagamento é o financeiro.')).toBeInTheDocument()
    expect(await within(detail).findByRole('table', { name: 'Viagens do lote' })).toBeInTheDocument()
    expect(within(detail).getByText('Aguardando o financeiro registrar o pagamento ou a falha.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Marcar como pago|Registrar falha/ })).not.toBeInTheDocument()
    await audit()
  })

  it('o ?lote=ID também abre em leitura', async () => {
    renderBatches(makeService(), 'admin', '/app/admin/lotes?lote=b1')

    const dialog = await screen.findByRole('dialog', { name: 'Lote de pagamento' })
    expect(await within(dialog).findByText('Carlos Souza')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Marcar como pago|Registrar falha/ })).not.toBeInTheDocument()
  })
})
