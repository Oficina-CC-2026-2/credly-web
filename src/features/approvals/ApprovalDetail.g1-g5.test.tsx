import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../auth/services/auth-errors'
import type { TripPayment } from '../payments/types'
import { renderWithAuth } from '../../test-support/render-with-auth'
import { ApprovalDetail } from './ApprovalDetail'
import { TripExpensesTable } from './components/TripExpensesTable'
import { HttpApprovalService, approvalService } from './services/approval-service'
import { tripDetailFromDto, type ReviewExpenseDto, type TripDetailDto, type TripDto, type TripReviewDto } from './types'

// G1 (teste integrado, viagem eb0cb830-...): uma nota duplicada chega como `validado` e `conforme`.
// O risco só existe em `antifraud`. O JSON abaixo é o do relatório do testador (campos omitidos lá,
// como `source`, `confidence` e `corrections`, ficam omitidos aqui para provar que o painel aguenta).
const duplicateExpense = {
  id: 'expense-dup',
  category_id: 'food',
  amount: '49.90',
  expense_date: '2026-12-08',
  status: 'validado',
  policy_status: 'conforme',
  policy_reasons: [],
  ocr_status: 'concluido',
  receipt: null,
  antifraud: {
    requires_approver_review: true,
    risk_alerts: [{
      code: 'duplicidade_cnpj_data_valor',
      message: 'Outra despesa da empresa tem o mesmo CNPJ, data e valor lidos na nota',
    }],
    ocr: { issuer_cnpj: '11222333000181', amount: '49.90' },
  },
} as unknown as ReviewExpenseDto

const noPaymentYet = { getTripPayment: vi.fn<(tripId: string) => Promise<TripPayment>>().mockRejectedValue(new ApiError('Viagem ainda não aprovada', 409)) }

function tripDto(expenses: ReviewExpenseDto[], overrides: Partial<TripReviewDto> = {}): TripReviewDto {
  return {
    id: 'eb0cb830-3627-4ee0-a524-1925c5031aff', tenant_id: 'tenant-1', user_id: 'person-1', origin_city: 'Brasília',
    start_date: '2026-12-01', end_date: '2026-12-08', status: 'aguardando_aprovacao', total: '49.90', expenses,
    totals_by_category: [{ category_id: 'food', category_name: 'Alimentação', total: '49.90', expense_count: 1 }],
    antifraud: { requires_approver_review: true, expenses_to_review: 1, corrected_expenses: 0, risk_alert_count: 1 },
    ...overrides,
  }
}

function renderDetail() {
  return renderWithAuth(
    <Routes><Route path="/:tripId" element={<ApprovalDetail payments={noPaymentYet} />} /></Routes>,
    'admin',
    { route: '/eb0cb830-3627-4ee0-a524-1925c5031aff' },
  )
}

async function audit() {
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
}

beforeEach(() => vi.restoreAllMocks())
afterEach(() => vi.restoreAllMocks())

describe('G1: despesa validada e conforme, mas com risco antifraude', () => {
  beforeEach(() => {
    vi.spyOn(approvalService, 'getTripReview').mockResolvedValue(tripDto([duplicateExpense]))
  })

  it('mostra o risco e o motivo da revisão no detalhe, antes de qualquer ação de aprovar', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })
    const card = screen.getByRole('article', { name: /^1\. Alimentação/ })

    expect(within(card).getByTestId('expense-risk-flag')).toHaveTextContent('Risco: 1 alerta · requer sua revisão')
    expect(within(card).getByText('Outra despesa tem o mesmo emitente, data e valor')).toBeInTheDocument()
    expect(within(card).getByText('11.222.333/0001-81')).toBeInTheDocument()
    expect(within(card).getByText('Aguardando sua decisão')).toBeInTheDocument()

    // O risco vem antes do botão "Aprovar despesa" na ordem da página (leitor de tela e teclado).
    const flag = within(card).getByTestId('expense-risk-flag')
    const approve = within(card).getByRole('button', { name: 'Aprovar despesa' })
    expect(flag.compareDocumentPosition(approve) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('não mostra "Conforme a política" sozinho nem "Despesa registrada" como se a despesa estivesse limpa', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })
    const card = screen.getByRole('article', { name: /^1\. Alimentação/ })

    expect(within(card).queryByText('Conforme a política')).not.toBeInTheDocument()
    const policy = within(card).getByText('Conforme a política, mas há risco a conferir')
    // Em alerta (âmbar), nunca no verde de "conforme".
    expect(policy).toHaveClass('approval-badge--alerta')
    expect(policy).not.toHaveClass('approval-badge--conforme')
    expect(within(card).queryByText(/^Despesa registrada$/)).not.toBeInTheDocument()
    expect(card).toHaveTextContent('Registrada, com sinal de risco aguardando sua revisão')
  })

  it('trava "Aprovar viagem" e leva às despesas pendentes', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })

    expect(screen.getByRole('button', { name: 'Aprovar viagem' })).toBeDisabled()
    expect(screen.getByRole('heading', { name: /1 despesa aguarda sua decisão/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ver despesas pendentes/ })).toBeInTheDocument()
    await audit()
  })

  it('despesa sem nenhum sinal de risco continua com "Conforme a política" simples', async () => {
    const clean = {
      ...duplicateExpense,
      id: 'expense-clean',
      antifraud: { requires_approver_review: false, risk_alerts: [], ocr: null, corrections: [] },
    } as unknown as ReviewExpenseDto
    vi.spyOn(approvalService, 'getTripReview').mockResolvedValue(tripDto([clean], {
      antifraud: { requires_approver_review: false, expenses_to_review: 0, corrected_expenses: 0, risk_alert_count: 0 },
    }))
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })
    const card = screen.getByRole('article', { name: /^1\. Alimentação/ })

    expect(within(card).getByText('Conforme a política')).toHaveClass('approval-badge--conforme')
    expect(within(card).queryByTestId('expense-risk-flag')).not.toBeInTheDocument()
  })

  it('o alerta sozinho (sem requires_approver_review) também desmente o "conforme"', async () => {
    const alertOnly = {
      ...duplicateExpense,
      antifraud: { ...(duplicateExpense.antifraud as object), requires_approver_review: false },
    } as unknown as ReviewExpenseDto
    vi.spyOn(approvalService, 'getTripReview').mockResolvedValue(tripDto([alertOnly], { antifraud: null }))
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })
    const card = screen.getByRole('article', { name: /^1\. Alimentação/ })

    expect(within(card).getByTestId('expense-risk-flag')).toHaveTextContent('Risco: 1 alerta')
    expect(within(card).queryByText('Conforme a política')).not.toBeInTheDocument()
  })
})

describe('G1: tabela de despesas do Kanban', () => {
  it('a despesa duplicada não aparece como "Conforme" limpa', () => {
    const detail = tripDetailFromDto({
      ...tripDto([duplicateExpense]),
      origin_city: 'Brasília',
    } as TripDetailDto)
    render(
      <MemoryRouter>
        <TripExpensesTable detail={detail} readReceiptUrl={vi.fn().mockResolvedValue('https://exemplo.test/nota.png')} />
      </MemoryRouter>,
    )
    const row = screen.getAllByRole('row').find((item) => within(item).queryByText('Alimentação')) as HTMLElement

    expect(within(row).queryByText('Conforme')).not.toBeInTheDocument()
    expect(within(row).getByText('Conforme, mas há risco a conferir')).toHaveClass('status-badge--alerta')
    expect(within(row).getByText('Risco: 1 alerta · requer sua revisão')).toBeInTheDocument()
    expect(screen.getByText('Outra despesa tem o mesmo emitente, data e valor')).toBeInTheDocument()
  })
})

describe('G5: depois de rejeitar a viagem, o motivo aparece sem recarregar', () => {
  const rejectedResponse: TripDto = {
    id: 'eb0cb830-3627-4ee0-a524-1925c5031aff', tenant_id: 'tenant-1', user_id: 'person-1', origin_city: 'Brasília',
    start_date: '2026-12-01', end_date: '2026-12-08', status: 'rejeitada',
    rejection_reason: 'Viagem contém comprovante duplicado',
    decided_at: '2026-12-09T15:00:00Z',
    decided_by: { id: 'admin-1', name: 'Aurora Admin' },
  }

  async function rejectWith(reason: string) {
    const getReview = vi.spyOn(approvalService, 'getTripReview').mockResolvedValue(tripDto([], { antifraud: null }))
    renderDetail()
    await screen.findByRole('heading', { name: 'Brasília' })
    await userEvent.click(screen.getByRole('button', { name: 'Rejeitar viagem' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Motivo da rejeição' }), reason)
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar rejeição' }))
    await screen.findByText('Decisão registrada com sucesso.')
    return getReview
  }

  it('mostra o motivo gravado pela API, quem decidiu e quando, sem nova leitura da viagem', async () => {
    // Serviço real com a resposta HTTP do servidor (200 com `rejection_reason`).
    const api = { request: vi.fn().mockResolvedValue(rejectedResponse) }
    const http = new HttpApprovalService(api as never)
    vi.spyOn(approvalService, 'rejectTrip').mockImplementation((id, reason) => http.rejectTrip(id, reason))

    const getReview = await rejectWith('Viagem contém comprovante duplicado')

    expect(api.request).toHaveBeenCalledWith('/trips/eb0cb830-3627-4ee0-a524-1925c5031aff/reject', expect.objectContaining({ method: 'POST', body: JSON.stringify({ reason: 'Viagem contém comprovante duplicado' }) }))
    const decision = screen.getByRole('region', { name: 'Decisão da viagem' })
    expect(within(decision).getByText('Viagem rejeitada')).toBeInTheDocument()
    expect(decision).toHaveTextContent('Motivo: Viagem contém comprovante duplicado')
    expect(decision).not.toHaveTextContent('não informado')
    expect(decision).toHaveTextContent('Por Aurora Admin')
    expect(getReview).toHaveBeenCalledTimes(1)
  })

  it('se a resposta vier sem o motivo, usa o que o gestor digitou', async () => {
    vi.spyOn(approvalService, 'rejectTrip').mockResolvedValue({
      id: 'eb0cb830-3627-4ee0-a524-1925c5031aff', tenantId: 'tenant-1', userId: 'person-1', originCity: 'Brasília',
      startDate: '2026-12-01', endDate: '2026-12-08', status: 'rejeitada', rejectionReason: null,
    })
    await rejectWith('Duplicidade confirmada no teste integrado')

    const decision = screen.getByRole('region', { name: 'Decisão da viagem' })
    expect(decision).toHaveTextContent('Motivo: Duplicidade confirmada no teste integrado')
    expect(decision).not.toHaveTextContent('não informado')
  })
})
