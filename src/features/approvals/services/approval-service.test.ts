import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../auth/services/auth-errors'
import { tokenStore } from '../../auth/services/token-store'
import { HttpApprovalService, RISK_SUMMARY_MAX_PAGES, RISK_SUMMARY_PAGE_SIZE } from './approval-service'
import type { TripDetailDto, TripDto } from '../types'

const tripDto: TripDto = {
  id: 'trip-1',
  tenant_id: 'tenant-1',
  user_id: 'user-2',
  origin_city: 'Brasília',
  start_date: '2026-10-20',
  end_date: '2026-10-24',
  status: 'aguardando_aprovacao',
}

describe('S5-09 · contrato HTTP do painel de aprovação', () => {
  // Uma consulta por status do quadro, cada uma com a janela das 200 mais recentes.
  const byStatus = (items: Record<string, TripDto[]>) => vi.fn().mockImplementation(async (path: string) => {
    const status = new URL(path, 'http://x').searchParams.get('status') ?? ''
    const list = items[status] ?? []
    return { items: list, page: 1, page_size: 200, total: list.length }
  })

  it('pede cada coluna do quadro por status, em uma janela de 200, e converte para o modelo da tela', async () => {
    const request = byStatus({ aguardando_aprovacao: [tripDto] })
    const trips = await new HttpApprovalService({ request }).listTrips()

    expect(request).toHaveBeenCalledTimes(3)
    expect(request).toHaveBeenCalledWith('/trips?status=aguardando_aprovacao&limit=200&offset=0', { authenticated: true })
    expect(request).toHaveBeenCalledWith('/trips?status=aprovada&limit=200&offset=0', { authenticated: true })
    expect(request).toHaveBeenCalledWith('/trips?status=rejeitada&limit=200&offset=0', { authenticated: true })
    expect(trips).toEqual([{
      id: 'trip-1', tenantId: 'tenant-1', userId: 'user-2', originCity: 'Brasília',
      startDate: '2026-10-20', endDate: '2026-10-24', status: 'aguardando_aprovacao',
    }])
  })

  it('não carrega o histórico inteiro: nem pagina, nem pede viagens abertas ou encerradas', async () => {
    const request = vi.fn().mockResolvedValue({ items: [tripDto], page: 1, page_size: 200, total: 5000 })
    await new HttpApprovalService({ request }).listTrips()

    expect(request).toHaveBeenCalledTimes(3)
    const urls = request.mock.calls.map(([path]) => String(path))
    expect(urls.every((url) => url.includes('limit=200&offset=0'))).toBe(true)
    expect(urls.some((url) => /status=(aberta|encerrada)/.test(url) || !url.includes('status='))).toBe(false)
  })

  it('junta as colunas na ordem aguardando, aprovada, rejeitada', async () => {
    const request = byStatus({
      rejeitada: [{ ...tripDto, id: 'trip-r', status: 'rejeitada' }],
      aprovada: [{ ...tripDto, id: 'trip-a', status: 'aprovada' }],
      aguardando_aprovacao: [tripDto, { ...tripDto, id: 'trip-2' }],
    })
    const trips = await new HttpApprovalService({ request }).listTrips()

    expect(trips.map((trip) => trip.id)).toEqual(['trip-1', 'trip-2', 'trip-a', 'trip-r'])
  })

  it('envia o período como from e to (datas de início) em todas as consultas', async () => {
    const request = byStatus({})
    await new HttpApprovalService({ request }).listTrips({ from: '2026-10-01', to: '2026-10-31' })

    expect(request).toHaveBeenCalledTimes(3)
    for (const [path] of request.mock.calls) {
      const params = new URL(String(path), 'http://x').searchParams
      expect(params.get('from')).toBe('2026-10-01')
      expect(params.get('to')).toBe('2026-10-31')
    }
  })

  it('período só com um limite envia apenas esse limite', async () => {
    const request = byStatus({})
    await new HttpApprovalService({ request }).listTrips({ from: '2026-10-01' })

    for (const [path] of request.mock.calls) {
      const params = new URL(String(path), 'http://x').searchParams
      expect(params.get('from')).toBe('2026-10-01')
      expect(params.has('to')).toBe(false)
    }
  })

  it('falha de uma das consultas chega à tela em vez de um quadro incompleto', async () => {
    const request = vi.fn().mockImplementation(async (path: string) => {
      if (path.includes('status=aprovada')) throw new ApiError('A API respondeu com erro.', 500)
      return { items: [], page: 1, page_size: 200, total: 0 }
    })

    await expect(new HttpApprovalService({ request }).listTrips()).rejects.toMatchObject({ status: 500 })
  })

  it('detalha a viagem trocando o id da categoria pelo nome', async () => {
    const detail: TripDetailDto = {
      ...tripDto,
      total: '1335.40',
      totals_by_category: [{ category_id: 'cat-1', category_name: 'Hospedagem', total: '1250.00' }],
      expenses: [
        { id: 'exp-1', category_id: 'cat-1', amount: '1250.00', expense_date: '2026-10-20', policy_status: 'conforme', policy_reasons: [] },
        { id: 'exp-2', category_id: 'cat-x', amount: '85.40', expense_date: '2026-10-21', policy_status: 'alerta', policy_reasons: ['Acima do limite'] },
      ],
    }
    const request = vi.fn().mockResolvedValue(detail)
    const result = await new HttpApprovalService({ request }).getTripDetail('trip-1')

    expect(request).toHaveBeenCalledWith('/trips/trip-1', { authenticated: true })
    expect(result.total).toBe('1335.40')
    expect(result.expenses).toEqual([
      {
        id: 'exp-1', date: '2026-10-20', categoryName: 'Hospedagem', amount: '1250.00', policyStatus: 'conforme', policyReasons: [],
        ocrStatus: null, hasReceipt: false, objectKey: null, risk: null,
      },
      {
        id: 'exp-2', date: '2026-10-21', categoryName: 'Sem categoria', amount: '85.40', policyStatus: 'alerta', policyReasons: ['Acima do limite'],
        ocrStatus: null, hasReceipt: false, objectKey: null, risk: null,
      },
    ])
  })

  it('leva ao detalhe o comprovante, a chave da nota e o status da leitura (OCR) de cada despesa', async () => {
    const detail: TripDetailDto = {
      ...tripDto,
      total: '1340.00',
      totals_by_category: [
        { category_id: 'cat-1', category_name: 'Hospedagem', total: '1250.00' },
        { category_id: 'cat-2', category_name: 'Alimentação', total: '90.00' },
      ],
      expenses: [
        {
          id: 'exp-1', category_id: 'cat-1', amount: '1250.00', expense_date: '2026-10-20', status: 'validado',
          policy_status: 'conforme', policy_reasons: [], ocr_status: 'concluido',
          receipt: { object_key: 'tenant/receipts/hotel.jpg', ocr_status: 'concluido' },
        },
        {
          id: 'exp-2', category_id: 'cat-2', amount: '90.00', expense_date: '2026-10-21', status: 'revisar',
          policy_status: 'alerta', policy_reasons: [], receipt: { object_key: 'tenant/receipts/almoco.pdf', ocr_status: 'processando' },
        },
        {
          id: 'exp-3', category_id: 'cat-2', amount: '0.00', expense_date: '2026-10-22', status: 'validado',
          policy_status: null, policy_reasons: [], receipt: null,
        },
      ],
    }
    const result = await new HttpApprovalService({ request: vi.fn().mockResolvedValue(detail) }).getTripDetail('trip-1')

    expect(result.expenses.map(({ id, status, hasReceipt, ocrStatus, objectKey }) => ({ id, status, hasReceipt, ocrStatus, objectKey }))).toEqual([
      { id: 'exp-1', status: 'validado', hasReceipt: true, ocrStatus: 'concluido', objectKey: 'tenant/receipts/hotel.jpg' },
      // sem ocr_status na despesa, vale o do comprovante
      { id: 'exp-2', status: 'revisar', hasReceipt: true, ocrStatus: 'processando', objectKey: 'tenant/receipts/almoco.pdf' },
      { id: 'exp-3', status: 'validado', hasReceipt: false, ocrStatus: null, objectKey: null },
    ])
  })

  it('has_receipt da API vale mesmo sem a chave da nota', async () => {
    const detail: TripDetailDto = {
      ...tripDto,
      total: '10.00',
      totals_by_category: [{ category_id: 'cat-1', category_name: 'Hospedagem', total: '10.00' }],
      expenses: [{ id: 'exp-1', category_id: 'cat-1', amount: '10.00', expense_date: '2026-10-20', policy_status: null, policy_reasons: [], has_receipt: true }],
    }
    const result = await new HttpApprovalService({ request: vi.fn().mockResolvedValue(detail) }).getTripDetail('trip-1')

    expect(result.expenses[0]).toMatchObject({ hasReceipt: true, objectKey: null })
  })

  it('busca os nomes da equipe em GET /users', async () => {
    const request = vi.fn().mockResolvedValue([{ id: 'user-2', name: 'Carlos Souza', email: 'c@x.com', role: 'user' }])
    expect(await new HttpApprovalService({ request }).listTeamMembers()).toEqual([{ id: 'user-2', name: 'Carlos Souza' }])
    expect(request).toHaveBeenCalledWith('/users', { authenticated: true })
  })

  it('aprova com POST /trips/{id}/approve sem corpo', async () => {
    const request = vi.fn().mockResolvedValue({ ...tripDto, status: 'aprovada' })
    const trip = await new HttpApprovalService({ request }).approveTrip('trip-1')

    expect(request).toHaveBeenCalledWith('/trips/trip-1/approve', { method: 'POST', authenticated: true })
    expect(trip.status).toBe('aprovada')
  })

  it('rejeita com POST /trips/{id}/reject enviando o motivo como reason', async () => {
    const request = vi.fn().mockResolvedValue({ ...tripDto, status: 'rejeitada' })
    const trip = await new HttpApprovalService({ request }).rejectTrip('trip-1', 'Despesa sem comprovante válido')

    expect(request).toHaveBeenCalledWith('/trips/trip-1/reject', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ reason: 'Despesa sem comprovante válido' }),
    })
    expect(trip.status).toBe('rejeitada')
  })

  it('escapa o id da viagem no caminho', async () => {
    const request = vi.fn().mockResolvedValue({ ...tripDto, status: 'aprovada' })
    await new HttpApprovalService({ request }).approveTrip('../users')
    expect(request).toHaveBeenCalledWith('/trips/..%2Fusers/approve', { method: 'POST', authenticated: true })
  })

  it('exige motivo na rejeição da viagem e envia o texto sem espaços nas pontas', async () => {
    const request = vi.fn().mockResolvedValue({ ...tripDto, status: 'rejeitada' })
    const service = new HttpApprovalService({ request })

    await expect(service.rejectTrip('trip-1', '  ')).rejects.toThrow('motivo')
    expect(request).not.toHaveBeenCalled()
    await service.rejectTrip('trip-1', ' Nota ilegível ')
    expect(request).toHaveBeenCalledWith('/trips/trip-1/reject', {
      method: 'POST', authenticated: true, body: JSON.stringify({ reason: 'Nota ilegível' }),
    })
  })
})

describe('tela de revisão da viagem (mesmo serviço do quadro)', () => {
  it('busca a viagem com comprovantes e status da leitura em GET /trips/{id}', async () => {
    const request = vi.fn().mockResolvedValue({ id: 'trip/1' })
    await new HttpApprovalService({ request }).getTripReview('trip/1')
    expect(request).toHaveBeenCalledWith('/trips/trip%2F1', { authenticated: true })
  })

  it('consulta a leitura da nota em GET /expenses/{id}/ocr', async () => {
    const request = vi.fn().mockResolvedValue({ extraction: null })
    await new HttpApprovalService({ request }).getExpenseOcr('exp/1')
    expect(request).toHaveBeenCalledWith('/expenses/exp%2F1/ocr', { authenticated: true })
  })

  it('solicita leitura privada por POST sem colocar a chave na URL', async () => {
    const request = vi.fn().mockResolvedValue({ read_url: 'https://storage.example/private' })
    expect(await new HttpApprovalService({ request }).readReceiptUrl('tenant/receipts/nota.jpg')).toBe('https://storage.example/private')
    expect(request).toHaveBeenCalledWith('/uploads/receipts/read', {
      method: 'POST', authenticated: true, body: JSON.stringify({ object_key: 'tenant/receipts/nota.jpg' }),
    })
  })

  it('recusa URL de leitura que não seja http(s)', async () => {
    const request = vi.fn().mockResolvedValue({ read_url: 'javascript:alert(1)' })
    await expect(new HttpApprovalService({ request }).readReceiptUrl('k')).rejects.toThrow('indisponível')
  })

  it('falha da API na revisão, na leitura e na foto da nota chega à tela, sem nota fictícia', async () => {
    const service = new HttpApprovalService({ request: vi.fn().mockRejectedValue(new ApiError('A API respondeu com erro.', 500)) })

    await expect(service.getTripReview('trip-1')).rejects.toMatchObject({ status: 500 })
    await expect(service.getExpenseOcr('exp-1')).rejects.toMatchObject({ status: 500 })
    await expect(service.readReceiptUrl('demo/receipts/hotel-joinville.jpg')).rejects.toMatchObject({ status: 500 })
  })

  it('exige motivo e envia a rejeição da despesa no contrato da S5-08', async () => {
    const request = vi.fn().mockResolvedValue({ status: 'rejeitada' })
    const service = new HttpApprovalService({ request })
    await expect(service.decideExpense('exp/1', 'reject', '  ')).rejects.toThrow('motivo')
    expect(request).not.toHaveBeenCalled()
    await service.decideExpense('exp/1', 'reject', ' Nota ilegível ')
    expect(request).toHaveBeenCalledWith('/expenses/exp%2F1/reject', {
      method: 'POST', authenticated: true, body: JSON.stringify({ reason: 'Nota ilegível' }),
    })
  })

  it('aprova a despesa sem corpo', async () => {
    const request = vi.fn().mockResolvedValue({ status: 'aprovada' })
    await new HttpApprovalService({ request }).decideExpense('exp-1', 'approve')
    expect(request).toHaveBeenCalledWith('/expenses/exp-1/approve', { method: 'POST', authenticated: true })
  })

  it('expõe indisponibilidade da decisão por despesa sem simular sucesso', async () => {
    const request = vi.fn().mockRejectedValue(new ApiError('Not Found', 404))
    await expect(new HttpApprovalService({ request }).decideExpense('1', 'approve')).rejects.toThrow('decisão não foi salva')
  })
})

describe('sinais de risco no detalhe e no resumo do quadro', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    tokenStore.clear()
  })

  const antifraud = { requires_approver_review: true, expenses_to_review: 1, corrected_expenses: 1, risk_alert_count: 2 }
  const pending = (id: string, summary?: typeof antifraud | null) => ({ ...tripDto, id, ...(summary === undefined ? {} : { antifraud: summary }) })
  const page = (items: unknown[], pageNumber: number, total: number) => ({ items, page: pageNumber, page_size: RISK_SUMMARY_PAGE_SIZE, total })

  it('o detalhe da viagem leva o resumo e os sinais de cada despesa', async () => {
    const detail: TripDetailDto = {
      ...tripDto,
      total: '1500.00',
      totals_by_category: [{ category_id: 'cat-1', category_name: 'Alimentação', total: '1500.00' }],
      antifraud,
      expenses: [{
        id: 'exp-1', category_id: 'cat-1', amount: '1500.00', expense_date: '2026-10-20', status: 'revisao_aprovador',
        policy_status: 'conforme', policy_reasons: [],
        antifraud: {
          requires_approver_review: true,
          risk_alerts: [{ code: 'divergencia_valor', message: 'Valor difere', details: { declared: '1500.00', read: '139.75' } }],
          ocr: { source: 'ocr', amount: '139.75', issuer_cnpj: '12345678000190', confidence: '0.6100' },
          corrections: [{
            corrected_by: { id: 'u1', name: 'Carlos Souza' },
            corrected_at: '2026-10-21T12:00:00Z',
            before: { amount: '139.75', category_id: 'cat-1', category_name: 'Alimentação', expense_date: '2026-10-20' },
            after: { amount: '1500.00', category_id: 'cat-1', category_name: 'Alimentação', expense_date: '2026-10-20' },
          }],
        },
      }],
    }
    const result = await new HttpApprovalService({ request: vi.fn().mockResolvedValue(detail) }).getTripDetail('trip-1')

    expect(result.risk).toEqual({ requiresReview: true, expensesToReview: 1, correctedExpenses: 1, alertCount: 2 })
    expect(result.expenses[0].status).toBe('revisao_aprovador')
    expect(result.expenses[0].risk).toMatchObject({
      requiresReview: true,
      alerts: [{ code: 'divergencia_valor' }],
      ocr: { issuerCnpj: '12345678000190', confidence: 0.61 },
      corrections: [{ correctedBy: { name: 'Carlos Souza' }, before: { amount: '139.75' }, after: { amount: '1500.00' } }],
    })
  })

  it('pede o resumo de risco em GET /approvals/trips com o maior page_size e indexa por viagem', async () => {
    const request = vi.fn().mockResolvedValue(page([pending('t-1', antifraud), pending('t-2', { ...antifraud, requires_approver_review: false, expenses_to_review: 0, corrected_expenses: 0, risk_alert_count: 0 })], 1, 2))
    const summaries = await new HttpApprovalService({ request }).listRiskSummaries()

    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('/approvals/trips?page=1&page_size=100', { authenticated: true })
    expect([...summaries.keys()]).toEqual(['t-1', 't-2'])
    expect(summaries.get('t-1')).toEqual({ requiresReview: true, expensesToReview: 1, correctedExpenses: 1, alertCount: 2 })
    expect(summaries.get('t-2')).toEqual({ requiresReview: false, expensesToReview: 0, correctedExpenses: 0, alertCount: 0 })
  })

  it('ignora viagem sem bloco antifraud (servidor antigo)', async () => {
    const request = vi.fn().mockResolvedValue(page([pending('t-1'), pending('t-2', null), pending('t-3', antifraud)], 1, 3))
    const summaries = await new HttpApprovalService({ request }).listRiskSummaries()

    expect([...summaries.keys()]).toEqual(['t-3'])
  })

  it('percorre as páginas até o total', async () => {
    const request = vi.fn().mockImplementation(async (path: string) => {
      const pageNumber = Number(new URL(path, 'http://x').searchParams.get('page'))
      return page([pending(`t-${pageNumber}`, antifraud)], pageNumber, 250)
    })
    const summaries = await new HttpApprovalService({ request }).listRiskSummaries()

    expect(request).toHaveBeenCalledTimes(3)
    expect([...summaries.keys()]).toEqual(['t-1', 't-2', 't-3'])
  })

  it('para na primeira página quando o total cabe nela', async () => {
    const request = vi.fn().mockResolvedValue(page([pending('t-1', antifraud)], 1, 100))
    await new HttpApprovalService({ request }).listRiskSummaries()

    expect(request).toHaveBeenCalledTimes(1)
  })

  it('não passa de três páginas mesmo com fila maior', async () => {
    const request = vi.fn().mockImplementation(async (path: string) => {
      const pageNumber = Number(new URL(path, 'http://x').searchParams.get('page'))
      return page([pending(`t-${pageNumber}`, antifraud)], pageNumber, 5000)
    })
    const summaries = await new HttpApprovalService({ request }).listRiskSummaries()

    expect(RISK_SUMMARY_MAX_PAGES).toBe(3)
    expect(request).toHaveBeenCalledTimes(3)
    expect(summaries.size).toBe(3)
  })

  it('fila vazia não pede outra página', async () => {
    const request = vi.fn().mockResolvedValue(page([], 1, 9999))
    expect((await new HttpApprovalService({ request }).listRiskSummaries()).size).toBe(0)
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('falha da API chega a quem chamou, sem resumo inventado', async () => {
    const request = vi.fn().mockRejectedValue(new ApiError('Você não tem permissão para realizar esta ação.', 403))

    await expect(new HttpApprovalService({ request }).listRiskSummaries()).rejects.toMatchObject({ status: 403 })
  })

  it('em sessão de demonstração devolve um mapa vazio sem chamar a API', async () => {
    vi.stubEnv('VITE_DEMO_MODE', 'true')
    tokenStore.set({ accessToken: 'demo-access-token', demoUser: '{}' })
    const request = vi.fn()
    const summaries = await new HttpApprovalService({ request }).listRiskSummaries()

    expect(summaries.size).toBe(0)
    expect(request).not.toHaveBeenCalled()
  })

  it('com o modo de demonstração ligado e a API fora do ar, devolve um mapa vazio', async () => {
    vi.stubEnv('VITE_DEMO_MODE', 'true')
    const summaries = await new HttpApprovalService({ request: vi.fn().mockRejectedValue(new ApiError('fora', 502)) }).listRiskSummaries()

    expect(summaries.size).toBe(0)
  })
})
