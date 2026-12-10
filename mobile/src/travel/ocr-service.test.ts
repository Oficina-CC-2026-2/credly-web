import { MobileApiClient } from '../auth/api-client'
import { ApiError, FutureExpenseDateError } from '../auth/errors'
import { HttpOcrService, parseOcrStatus } from './ocr-service'
import { receiptStatus } from './receipt-status'

function api(request: jest.Mock) {
  return { request } as unknown as MobileApiClient
}

describe('contrato do OCR (S5-03/S5-04) consumido pelo app', () => {
  it('lê GET /expenses/{id}/ocr e normaliza as sugestões da nota', async () => {
    const request = jest.fn().mockResolvedValue({
      expense_id: 'exp-1',
      amount: '75.50',
      category_id: 'cat-2',
      expense_date: '2026-10-21',
      status: 'revisar',
      ocr_status: 'concluido',
      extraction: { amount: '120.00', category_id: 'cat-1', expense_date: null, confidence: '0.45' },
    })
    await expect(new HttpOcrService(api(request)).get('exp/1')).resolves.toEqual({
      expenseId: 'exp-1',
      amount: '75.50',
      categoryId: 'cat-2',
      expenseDate: '2026-10-21',
      status: 'revisar',
      ocrStatus: 'concluido',
      extraction: { amount: '120.00', categoryId: 'cat-1', expenseDate: null, confidence: 0.45 },
    })
    expect(request).toHaveBeenCalledWith('/expenses/exp%2F1/ocr', { authenticated: true })
  })

  it('aceita resultado ainda sem extração e descarta confiança fora de [0,1]', async () => {
    const service = new HttpOcrService(api(jest.fn()
      .mockResolvedValueOnce({
        expense_id: 'e', amount: 10, category_id: 'c', expense_date: '2026-10-21',
        status: 'registrada', ocr_status: 'pendente', extraction: null,
      })
      .mockResolvedValueOnce({
        expense_id: 'e', amount: '10.00', category_id: 'c', expense_date: '2026-10-21',
        status: 'revisar', ocr_status: 'concluido', extraction: { amount: null, confidence: 7 },
      })))
    await expect(service.get('e')).resolves.toMatchObject({ amount: '10', ocrStatus: 'pendente', extraction: null })
    await expect(service.get('e')).resolves.toMatchObject({
      extraction: { amount: null, categoryId: null, expenseDate: null, confidence: null },
    })
  })

  it('rejeita resposta fora do contrato em vez de inventar status', async () => {
    const request = jest.fn().mockResolvedValue({ amount: '1.00' })
    await expect(new HttpOcrService(api(request)).get('e')).rejects.toThrow('formato inválido')
  })

  it('envia só os três campos finais em PATCH /expenses/{id}/ocr', async () => {
    const request = jest.fn().mockResolvedValue({
      id: 'exp-1', trip_id: 't', category_id: 'cat-1', amount: '120.00', expense_date: '2026-10-21',
      status: 'validado', policy_status: null, policy_reasons: [], ocr_status: 'concluido', receipt: null,
    })
    await expect(new HttpOcrService(api(request)).correct('exp-1', {
      amount: '120.00', categoryId: 'cat-1', expenseDate: '2026-10-21',
    })).resolves.toEqual({
      id: 'exp-1', amount: '120.00', categoryId: 'cat-1', expenseDate: '2026-10-21',
      status: 'validado', policyStatus: null, policyReasons: [],
    })
    const [path, options] = request.mock.calls[0]
    expect(path).toBe('/expenses/exp-1/ocr')
    expect(options).toMatchObject({ method: 'PATCH', authenticated: true })
    expect(JSON.parse(options.body)).toEqual({ amount: '120.00', category_id: 'cat-1', expense_date: '2026-10-21' })
  })

  it('não confirma correção quando a política vem fora do contrato', async () => {
    const request = jest.fn().mockResolvedValue({
      id: 'e', amount: '1.00', category_id: 'c', expense_date: '2026-10-21',
      status: 'validado', policy_status: 'talvez', policy_reasons: [],
    })
    await expect(new HttpOcrService(api(request)).correct('e', {
      amount: '1.00', categoryId: 'c', expenseDate: '2026-10-21',
    })).rejects.toThrow('não confirmou')
  })
})

describe('correção do colaborador (PATCH /expenses/{id}/ocr)', () => {
  it('devolve o status revisao_aprovador sem validar a despesa', async () => {
    const request = jest.fn().mockResolvedValue({
      id: 'e', amount: '1500.00', category_id: 'c', expense_date: '2026-12-08', status: 'revisao_aprovador',
      policy_status: 'conforme', policy_reasons: [],
    })
    const corrected = await new HttpOcrService(api(request)).correct('e', { amount: '1500.00', categoryId: 'c', expenseDate: '2026-12-08' })
    expect(corrected.status).toBe('revisao_aprovador')
    expect(receiptStatus({ status: corrected.status, ocrStatus: 'concluido' })).toBe('revisao-aprovador')
  })

  it('traduz o 422 de data no futuro para um erro próprio', async () => {
    const request = jest.fn().mockRejectedValue(new ApiError('Data da despesa não pode estar no futuro', 422))
    await expect(new HttpOcrService(api(request)).correct('e', { amount: '10.00', categoryId: 'c', expenseDate: '2027-06-01' }))
      .rejects.toBeInstanceOf(FutureExpenseDateError)
  })
})

describe('status da nota exibido ao colaborador (S5-05)', () => {
  it.each([
    [{ status: 'registrada', ocrStatus: null }, 'sem-nota'],
    [{ status: 'registrada', ocrStatus: 'pendente' }, 'processando'],
    [{ status: 'registrada', ocrStatus: 'processando' }, 'processando'],
    [{ status: 'validado', ocrStatus: 'concluido' }, 'validado'],
    [{ status: 'revisar', ocrStatus: 'concluido' }, 'revisar'],
    [{ status: 'revisao_aprovador', ocrStatus: 'concluido' }, 'revisao-aprovador'],
    [{ status: 'registrada', ocrStatus: 'falhou' }, 'falhou'],
    [{ status: 'registrada', ocrStatus: 'erro' }, 'falhou'],
    [{ status: 'registrada', ocrStatus: 'concluido' }, 'lida'],
    [{ status: 'registrada', ocrStatus: 'desconhecido' }, 'sem-nota'],
  ])('%o → %s', (input, expected) => {
    expect(receiptStatus(input)).toBe(expected)
  })

  it('reconhece o estado `erro` do enum do backend ao ler a nota', async () => {
    const request = jest.fn().mockResolvedValue({
      expense_id: 'e', amount: '10.00', category_id: 'c', expense_date: '2026-10-21',
      status: 'registrada', ocr_status: 'erro', extraction: null,
    })

    const result = await new HttpOcrService(api(request)).get('e')

    expect(result.ocrStatus).toBe('erro')
    expect(parseOcrStatus('erro')).toBe('erro')
  })

  it('a decisão da despesa prevalece sobre o andamento da leitura', () => {
    expect(receiptStatus({ status: 'revisar', ocrStatus: 'processando' })).toBe('revisar')
    // Correção do colaborador aguardando o aprovador: nunca cai em "lida" nem "sem nota".
    expect(receiptStatus({ status: 'revisao_aprovador', ocrStatus: 'concluido' })).toBe('revisao-aprovador')
    expect(receiptStatus({ status: 'revisao_aprovador', ocrStatus: null })).toBe('revisao-aprovador')
    expect(receiptStatus({ status: 'revisao_aprovador', ocrStatus: 'processando' })).toBe('revisao-aprovador')
    expect(receiptStatus({ status: 'validado', ocrStatus: null })).toBe('validado')
  })
})
