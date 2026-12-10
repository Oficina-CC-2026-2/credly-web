import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../auth/services/auth-errors'
import type { TripPayment } from '../payments/types'
import { renderWithAuth } from '../../test-support/render-with-auth'
import { ApprovalDetail } from './ApprovalDetail'
import { approvalService } from './services/approval-service'
import type { ExpenseAntifraudDto, ReviewExpenseDto, TripAntifraudSummaryDto, TripReviewDto } from './types'

const PENDING_409 = 'Há despesa com correção manual ou alerta antifraude sem decisão do gestor; aprove ou rejeite cada uma antes de decidir a viagem'

const alertsAndCorrection: ExpenseAntifraudDto = {
  requires_approver_review: true,
  risk_alerts: [
    { code: 'divergencia_valor', message: 'Valor declarado (R$ 1.500,00) difere do valor lido na nota (R$ 139,75)', details: { declared: '1500.00', read: '139.75', source: 'ocr' } },
    { code: 'divergencia_categoria', message: 'Categoria declarada (Outros) difere da categoria sugerida pela leitura da nota (Alimentação)', details: { declared_name: 'Outros', read_name: 'Alimentação', source: 'ocr' } },
  ],
  ocr: { source: 'ocr', amount: '139.75', category_name: 'Alimentação', expense_date: '2026-11-02', issuer_cnpj: '11222333000181', confidence: '0.6100', nfce_access_key: null },
  corrections: [{
    corrected_by: { id: 'person-1', name: 'Ana Souza' },
    corrected_at: '2026-11-03T01:30:00Z',
    before: { amount: '139.75', category_id: 'food', category_name: 'Alimentação', expense_date: '2026-11-02' },
    after: { amount: '1500.00', category_id: 'other', category_name: 'Outros', expense_date: '2026-11-02' },
  }],
}

const reviewedExpense: ReviewExpenseDto = {
  id: 'expense-1', category_id: 'other', amount: '1500.00', expense_date: '2026-11-02', status: 'revisao_aprovador',
  policy_status: 'conforme', policy_reasons: [], ocr_status: 'concluido', receipt: null, antifraud: alertsAndCorrection,
}
const cleanExpense: ReviewExpenseDto = {
  id: 'expense-2', category_id: 'food', amount: '42.00', expense_date: '2026-11-03', status: 'validado',
  policy_status: 'conforme', policy_reasons: [], ocr_status: 'concluido', receipt: null,
  antifraud: { requires_approver_review: false, risk_alerts: [], ocr: null, corrections: [] },
}
const pendingSummary: TripAntifraudSummaryDto = { requires_approver_review: true, expenses_to_review: 1, corrected_expenses: 1, risk_alert_count: 2 }
const decidedSummary: TripAntifraudSummaryDto = { requires_approver_review: false, expenses_to_review: 0, corrected_expenses: 1, risk_alert_count: 2 }

function tripWith(expenses: ReviewExpenseDto[], overrides: Partial<TripReviewDto> = {}): TripReviewDto {
  return {
    id: 'trip-1', tenant_id: 'tenant-1', user_id: 'person-1', origin_city: 'Brasília', start_date: '2026-11-01', end_date: '2026-11-05',
    status: 'aguardando_aprovacao', total: '1542.00', expenses,
    totals_by_category: [
      { category_id: 'other', category_name: 'Outros', total: '1500.00', expense_count: 1 },
      { category_id: 'food', category_name: 'Alimentação', total: '42.00', expense_count: 1 },
    ],
    antifraud: pendingSummary,
    ...overrides,
  }
}

const pendingTrip = tripWith([reviewedExpense, cleanExpense])
const decidedTrip = tripWith(
  [{ ...reviewedExpense, status: 'aprovada', antifraud: { ...alertsAndCorrection, requires_approver_review: false } }, cleanExpense],
  { antifraud: decidedSummary },
)

const payment = (overrides: Partial<TripPayment> = {}): TripPayment => ({
  tripId: 'trip-1', ownerId: 'person-1', ownerName: 'Ana Souza', originCity: 'Brasília', total: '1542.00', approvedAt: '2026-11-06T12:00:00Z',
  approvedByName: 'Gestor', paymentStatus: 'pendente', batchId: null, batchStatus: null, paidAt: null, paymentReference: null, paidByName: null, failureReason: null,
  ...overrides,
})

const noPayments = { getTripPayment: vi.fn<(tripId: string) => Promise<TripPayment>>().mockRejectedValue(new ApiError('Viagem ainda não aprovada', 409)) }

function renderDetail(route = '/trip-1', payments: { getTripPayment: (tripId: string) => Promise<TripPayment> } = noPayments, role: 'admin' | 'financeiro' = 'admin') {
  return renderWithAuth(
    <Routes><Route path="/:tripId" element={<ApprovalDetail payments={payments} />} /></Routes>,
    role,
    { route },
  )
}

const expenseCard = (position: number, category: string) => screen.getByRole('article', { name: new RegExp(`^${position}\\. ${category}`) })

async function audit() {
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
}

beforeEach(() => {
  vi.restoreAllMocks()
  noPayments.getTripPayment.mockClear()
  vi.spyOn(approvalService, 'getTripReview').mockResolvedValue(pendingTrip)
})
afterEach(() => vi.restoreAllMocks())

describe('sinais de risco por despesa', () => {
  it('mostra alertas em português, CNPJ, confiança e o antes e depois com quem corrigiu', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    const card = expenseCard(1, 'Outros')
    const signals = within(card).getByRole('region', { name: /Sinais de risco: despesa 1/ })
    expect(within(signals).getByText('O valor informado difere do valor da nota')).toBeInTheDocument()
    expect(within(signals).getByText('A categoria informada difere da sugerida pela nota')).toBeInTheDocument()
    expect(within(signals).getByText('11.222.333/0001-81')).toBeInTheDocument()
    expect(within(signals).getByText('61%')).toBeInTheDocument()
    expect(within(signals).getByText(/Corrigida por/)).toHaveTextContent('Corrigida por Ana Souza em 02/11/2026')
    const diff = within(signals).getByRole('table')
    expect(within(diff).getByRole('row', { name: /Valor/ })).toHaveTextContent(/R\$\s139,75.*R\$\s1\.500,00/)
    expect(within(diff).getByRole('row', { name: /Categoria/ })).toHaveTextContent(/Alimentação.*Outros/)

    // A despesa sem alertas mostra que está limpa; nenhuma delas exibe o termo antigo de política como alerta.
    expect(within(expenseCard(2, 'Alimentação')).getByText('Sem sinais de risco')).toBeInTheDocument()
  })

  it('mantém o botão de dados extraídos quando a despesa tem comprovante', async () => {
    vi.mocked(approvalService.getTripReview).mockResolvedValue(tripWith([{ ...reviewedExpense, receipt: { object_key: 'tenant/receipts/nota.pdf' } }]))
    vi.spyOn(approvalService, 'readReceiptUrl').mockResolvedValue('https://storage.test/nota.pdf')
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    expect(within(expenseCard(1, 'Outros')).getByRole('button', { name: 'Consultar dados extraídos' })).toBeInTheDocument()
  })

  it('despesa em revisao_aprovador tem rótulo próprio e as antigas mantêm o texto de sempre', async () => {
    const expenses: ReviewExpenseDto[] = [
      reviewedExpense,
      { ...cleanExpense, id: 'e-registrada', status: 'registrada', antifraud: null },
      { ...cleanExpense, id: 'e-revisar', status: 'revisar', antifraud: null },
      { ...cleanExpense, id: 'e-aprovada', status: 'aprovada', antifraud: null },
      { ...cleanExpense, id: 'e-rejeitada', status: 'rejeitada', antifraud: null },
    ]
    vi.mocked(approvalService.getTripReview).mockResolvedValue(tripWith(expenses))
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    expect(within(expenseCard(1, 'Outros')).getByText(/Correção do colaborador aguardando sua decisão/)).toBeInTheDocument()
    expect(within(expenseCard(2, 'Alimentação')).getByText(/Despesa registrada/)).toBeInTheDocument()
    expect(within(expenseCard(3, 'Alimentação')).getByText(/Revisão necessária/)).toBeInTheDocument()
    expect(within(expenseCard(4, 'Alimentação')).getByText(/Despesa aprovada/)).toBeInTheDocument()
    expect(within(expenseCard(5, 'Alimentação')).getByText(/Despesa rejeitada/)).toBeInTheDocument()
  })

  it('para o colaborador (antifraud nulo) não mostra bloco de risco nem trava a aprovação', async () => {
    vi.mocked(approvalService.getTripReview).mockResolvedValue(tripWith(
      [{ ...cleanExpense, antifraud: null }],
      { antifraud: null },
    ))
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    expect(screen.queryByRole('region', { name: /Sinais de risco/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/aguardam? sua decisão/)).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /sua decisão antes/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aprovar viagem' })).toBeEnabled()
  })

  it('servidor antigo (sem o campo antifraud) segue funcionando', async () => {
    const { antifraud: _omitted, ...legacy } = tripWith([{ ...cleanExpense }])
    void _omitted
    const legacyExpense = { ...legacy.expenses[0] }
    delete legacyExpense.antifraud
    vi.mocked(approvalService.getTripReview).mockResolvedValue({ ...legacy, expenses: [legacyExpense] })
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    expect(screen.queryByRole('region', { name: /Sinais de risco/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aprovar viagem' })).toBeEnabled()
  })
})

describe('despesas pendentes de decisão', () => {
  it('avisa quantas despesas aguardam, lista cada uma e trava "Aprovar viagem" com explicação visível', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    const block = screen.getByRole('region', { name: '1 despesa aguarda sua decisão antes de você poder aprovar a viagem' })
    expect(block).toHaveAttribute('id', 'despesas-pendentes')
    expect(within(block).getByText('2 alertas de risco · 1 despesa corrigida')).toBeInTheDocument()
    const link = within(block).getByRole('link', { name: /1\. Outros/ })
    expect(link).toHaveAttribute('href', `#despesa-expense-1`)
    expect(block).toHaveTextContent('Correção do colaborador · 2 alertas de risco')

    const approve = screen.getByRole('button', { name: 'Aprovar viagem' })
    expect(approve).toBeDisabled()
    const explanation = document.getElementById(approve.getAttribute('aria-describedby') ?? '')
    expect(explanation).toHaveTextContent('Para aprovar a viagem, decida antes a despesa pendente.')
    expect(within(explanation as HTMLElement).getByRole('link', { name: 'Ver despesas pendentes' })).toHaveAttribute('href', '#despesas-pendentes')
    // Rejeitar a viagem continua livre.
    expect(screen.getByRole('button', { name: 'Rejeitar viagem' })).toBeEnabled()
  })

  it('o link da lista leva o foco até a despesa', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    await user.click(within(screen.getByRole('region', { name: /sua decisão antes/ })).getByRole('link', { name: /1\. Outros/ }))

    expect(expenseCard(1, 'Outros')).toHaveFocus()
    expect(expenseCard(1, 'Outros')).toHaveAttribute('id', 'despesa-expense-1')
  })

  it('vindo do Kanban com #despesas-pendentes, foca a primeira despesa pendente', async () => {
    renderDetail('/trip-1#despesas-pendentes')
    await screen.findByRole('heading', { name: 'Brasília' })

    await waitFor(() => expect(expenseCard(1, 'Outros')).toHaveFocus())
  })

  it('aprovar a correção mostra antes e depois, recarrega a viagem e libera "Aprovar viagem"', async () => {
    const user = userEvent.setup()
    const getTripReview = vi.mocked(approvalService.getTripReview)
    getTripReview.mockResolvedValueOnce(pendingTrip).mockResolvedValue(decidedTrip)
    const decideExpense = vi.spyOn(approvalService, 'decideExpense').mockResolvedValue({ status: 'aprovada' })
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })
    expect(screen.getByRole('button', { name: 'Aprovar viagem' })).toBeDisabled()

    await user.click(within(expenseCard(1, 'Outros')).getByRole('button', { name: 'Aprovar despesa' }))
    const dialog = screen.getByRole('region', { name: /Aprovar a correção do colaborador na despesa de R\$\s1\.500,00\?/ })
    expect(dialog).toHaveFocus()
    expect(within(dialog).getByText('Você está aprovando a correção que o colaborador fez nesta despesa.')).toBeInTheDocument()
    expect(within(dialog).getByText('Valor').closest('div')).toHaveTextContent(/R\$\s139,75.*R\$\s1\.500,00/)
    expect(within(dialog).getByText('Categoria').closest('div')).toHaveTextContent(/Alimentação.*Outros/)
    expect(within(dialog).getByText('Data').closest('div')).toHaveTextContent(/02\/11\/2026.*sem alteração/)

    await user.click(within(dialog).getByRole('button', { name: 'Confirmar aprovação' }))

    expect(await screen.findByText('Decisão registrada com sucesso.')).toBeInTheDocument()
    expect(decideExpense).toHaveBeenCalledWith('expense-1', 'approve', '')
    expect(getTripReview).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Aprovar viagem' })).toBeEnabled())
    expect(screen.queryByRole('region', { name: /sua decisão antes/ })).not.toBeInTheDocument()
    expect(within(expenseCard(1, 'Outros')).getByText(/Despesa aprovada/)).toBeInTheDocument()
    // Os sinais continuam visíveis para consulta, mas sem o selo de pendência.
    expect(within(expenseCard(1, 'Outros')).getByText('O valor informado difere do valor da nota')).toBeInTheDocument()
    expect(within(expenseCard(1, 'Outros')).queryByText('Aguardando sua decisão')).not.toBeInTheDocument()
    expect(screen.getByText('Decisão registrada com sucesso.')).toHaveFocus()
  })

  it('despesa só com alerta (sem correção) avisa dos alertas ao aprovar e só rejeita com motivo', async () => {
    const user = userEvent.setup()
    const alertOnly: ReviewExpenseDto = { ...reviewedExpense, status: 'validado', antifraud: { ...alertsAndCorrection, corrections: [] } }
    vi.mocked(approvalService.getTripReview).mockResolvedValue(tripWith([alertOnly]))
    const decideExpense = vi.spyOn(approvalService, 'decideExpense').mockResolvedValue({ status: 'rejeitada' })
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    await user.click(within(expenseCard(1, 'Outros')).getByRole('button', { name: 'Aprovar despesa' }))
    expect(screen.getByText('Esta despesa tem 2 alertas de risco. Confira os sinais na despesa antes de aprovar.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar decisão' }))

    await user.click(within(expenseCard(1, 'Outros')).getByRole('button', { name: 'Rejeitar despesa' }))
    // O campo é obrigatório: sem motivo o formulário nem é enviado.
    await user.click(screen.getByRole('button', { name: 'Confirmar rejeição' }))
    expect(decideExpense).not.toHaveBeenCalled()
    await user.type(screen.getByRole('textbox', { name: 'Motivo da rejeição' }), 'Nota não confere')
    await user.click(screen.getByRole('button', { name: 'Confirmar rejeição' }))
    await waitFor(() => expect(decideExpense).toHaveBeenCalledWith('expense-1', 'reject', 'Nota não confere'))
  })

  it('Esc fecha o diálogo de decisão e devolve o foco ao botão que o abriu', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })
    const trigger = within(expenseCard(1, 'Outros')).getByRole('button', { name: 'Rejeitar despesa' })

    await user.click(trigger)
    expect(screen.getByRole('region', { name: /Rejeitar a correção do colaborador/ })).toHaveFocus()
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('region', { name: /Rejeitar a correção do colaborador/ })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('com despesa rejeitada explica que a viagem deve ser rejeitada para o colaborador corrigir', async () => {
    vi.mocked(approvalService.getTripReview).mockResolvedValue(tripWith(
      [{ ...cleanExpense, status: 'rejeitada' }],
      { antifraud: { requires_approver_review: false, expenses_to_review: 0, corrected_expenses: 0, risk_alert_count: 0 } },
    ))
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    expect(screen.getByRole('button', { name: 'Aprovar viagem' })).toBeDisabled()
    expect(screen.getByText(/Há despesa rejeitada, então a viagem não pode ser aprovada\. Rejeite a viagem para o colaborador corrigir/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rejeitar viagem' })).toBeEnabled()
    expect(screen.queryByRole('region', { name: /sua decisão antes/ })).not.toBeInTheDocument()
  })
})

describe('409 ao decidir a viagem', () => {
  it('pendência: fecha o diálogo, recarrega e leva o foco às despesas pendentes sem erro genérico', async () => {
    const user = userEvent.setup()
    // A tela abriu limpa; o colaborador corrigiu uma despesa depois disso.
    const staleTrip = tripWith([{ ...reviewedExpense, status: 'validado', antifraud: null }], { antifraud: null })
    vi.mocked(approvalService.getTripReview).mockResolvedValueOnce(staleTrip).mockResolvedValue(pendingTrip)
    const approveTrip = vi.spyOn(approvalService, 'approveTrip').mockRejectedValue(new ApiError(PENDING_409, 409))
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    await user.click(screen.getByRole('button', { name: 'Aprovar viagem' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar aprovação' }))

    await waitFor(() => expect(approveTrip).toHaveBeenCalledWith('trip-1'))
    const block = await screen.findByRole('region', { name: '1 despesa aguarda sua decisão antes de você poder aprovar a viagem' })
    await waitFor(() => expect(block).toHaveFocus())
    expect(within(block).getByText('A API recusou porque há despesas com correção ou alerta sem decisão. Decida cada uma abaixo.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Aprovar a viagem inteira/ })).not.toBeInTheDocument()
    expect(screen.queryByText(PENDING_409)).not.toBeInTheDocument()
    expect(approvalService.getTripReview).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Aprovar viagem' })).toBeDisabled()
  })

  it.each([
    ['Há despesa rejeitada; rejeite a viagem para o colaborador corrigir', 409],
    ['Viagem não está aguardando aprovação', 409],
    ['Viagem não encontrada', 404],
  ])('mantém a mensagem da API em "%s" (%i)', async (message, status) => {
    const user = userEvent.setup()
    vi.mocked(approvalService.getTripReview).mockResolvedValue(tripWith([{ ...cleanExpense, antifraud: null }], { antifraud: null }))
    vi.spyOn(approvalService, 'approveTrip').mockRejectedValue(new ApiError(message, status))
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    await user.click(screen.getByRole('button', { name: 'Aprovar viagem' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar aprovação' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('region', { name: /Aprovar a viagem inteira/ })).toBeInTheDocument()
    expect(screen.queryByText(/A API recusou porque há despesas/)).not.toBeInTheDocument()
  })
})

describe('situação do pagamento da viagem aprovada', () => {
  const approvedTrip = tripWith([{ ...cleanExpense, status: 'aprovada' }], { status: 'aprovada', antifraud: decidedSummary })

  beforeEach(() => { vi.mocked(approvalService.getTripReview).mockResolvedValue(approvedTrip) })

  it('mostra selo, referência, data, quem pagou e o lote', async () => {
    const getTripPayment = vi.fn().mockResolvedValue(payment({
      paymentStatus: 'paga', batchId: 'lote-9f3c', paidAt: '2026-11-10T15:45:00Z', paymentReference: 'PIX-2026-0042', paidByName: 'Maria Financeiro',
    }))
    renderDetail('/trip-1', { getTripPayment })
    await screen.findByRole('heading', { name: 'Brasília' })

    const section = await screen.findByRole('region', { name: 'Pagamento' })
    await waitFor(() => expect(within(section).getByText('Paga')).toBeInTheDocument())
    expect(getTripPayment).toHaveBeenCalledWith('trip-1')
    expect(within(section).getByText('PIX-2026-0042')).toBeInTheDocument()
    expect(within(section).getByText(/^10\/11\/2026,? 12:45$/)).toBeInTheDocument()
    expect(within(section).getByText('Maria Financeiro')).toBeInTheDocument()
    expect(within(section).getByText('lote-9f3c')).toBeInTheDocument()
  })

  it('mostra o motivo quando o pagamento falhou', async () => {
    renderDetail('/trip-1', { getTripPayment: vi.fn().mockResolvedValue(payment({ paymentStatus: 'falhou', batchId: 'lote-1', failureReason: 'Conta bancária inválida' })) })
    await screen.findByRole('heading', { name: 'Brasília' })

    const section = await screen.findByRole('region', { name: 'Pagamento' })
    expect(await within(section).findByText('Falhou')).toBeInTheDocument()
    expect(within(section).getByText('Conta bancária inválida')).toBeInTheDocument()
  })

  it('pagamento pendente explica que ainda não entrou em lote', async () => {
    renderDetail('/trip-1', { getTripPayment: vi.fn().mockResolvedValue(payment()) })
    await screen.findByRole('heading', { name: 'Brasília' })

    const section = await screen.findByRole('region', { name: 'Pagamento' })
    expect(await within(section).findByText('Pendente')).toBeInTheDocument()
    expect(within(section).getByText('Ainda não entrou em um lote de pagamento.')).toBeInTheDocument()
  })

  it.each([
    ['403', new ApiError('Você não tem permissão para realizar esta ação.', 403)],
    ['404', new ApiError('Pagamento não encontrado', 404)],
    ['409', new ApiError('Viagem ainda não aprovada', 409)],
    ['rede', new Error('offline')],
  ])('falha (%s) mostra "Situação de pagamento indisponível" e o resto da tela segue', async (_name, failure) => {
    renderDetail('/trip-1', { getTripPayment: vi.fn().mockRejectedValue(failure) })
    await screen.findByRole('heading', { name: 'Brasília' })

    expect(await screen.findByText('Situação de pagamento indisponível')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Despesas e comprovantes/ })).toBeInTheDocument()
  })

  it('só consulta o pagamento de viagem aprovada', async () => {
    vi.mocked(approvalService.getTripReview).mockResolvedValue(pendingTrip)
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    expect(noPayments.getTripPayment).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Pagamento' })).not.toBeInTheDocument()
  })

  it('sem o prop `payments`, a chamada real falha em silêncio e a tela segue', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    renderWithAuth(<Routes><Route path="/:tripId" element={<ApprovalDetail />} /></Routes>, 'admin', { route: '/trip-1' })
    await screen.findByRole('heading', { name: 'Brasília' })

    expect(await screen.findByText('Situação de pagamento indisponível', undefined, { timeout: 3000 })).toBeInTheDocument()
    expect(warn).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
  })
})

describe('acessibilidade do detalhe com sinais de risco', () => {
  it('detalhe com pendências e alertas passa na auditoria axe', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })
    await audit()
  })

  it('diálogo de aprovação da correção passa na auditoria axe', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })
    await user.click(within(expenseCard(1, 'Outros')).getByRole('button', { name: 'Aprovar despesa' }))
    await screen.findByRole('region', { name: /Aprovar a correção do colaborador/ })
    await audit()
  })

  it('viagem aprovada com o bloco de pagamento passa na auditoria axe', async () => {
    vi.mocked(approvalService.getTripReview).mockResolvedValue(tripWith([{ ...cleanExpense, status: 'aprovada' }], { status: 'aprovada', antifraud: decidedSummary }))
    renderDetail('/trip-1', { getTripPayment: vi.fn().mockResolvedValue(payment({ paymentStatus: 'paga', paidAt: '2026-11-10T15:45:00Z', paymentReference: 'PIX-1', paidByName: 'Maria' })) })
    await screen.findByRole('heading', { name: 'Brasília' })
    await within(await screen.findByRole('region', { name: 'Pagamento' })).findByText('Paga')
    await audit()
  })
})
