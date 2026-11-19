import * as FileSystem from 'expo-file-system/legacy'
import { MobileApiClient } from '../auth/api-client'
import { HttpExpenseService } from './expense-service'
import { HttpReceiptUploader } from './receipt-service'
import { HttpTripService } from './trip-service'

jest.mock('expo-file-system/legacy', () => ({
  createUploadTask: jest.fn(),
  FileSystemUploadType: { BINARY_CONTENT: 0 },
}))

function api(request: jest.Mock) {
  return { request } as unknown as MobileApiClient
}

describe('contratos de viagens e despesas', () => {
  it('edita os campos e usa a política reavaliada pelo servidor', async () => {
    const request = jest.fn().mockResolvedValue({ id: 'e1', policy_status: 'alerta', policy_reasons: ['Limite diário excedido.'], ocr_status: null })
    const result = await new HttpExpenseService(api(request)).update('e/1', { categoryId: 'c1', amount: '90.00', expenseDate: '2026-11-01' })
    expect(result.policyStatus).toBe('alerta')
    expect(request).toHaveBeenCalledWith('/expenses/e%2F1', { method: 'PATCH', authenticated: true, body: JSON.stringify({ category_id: 'c1', amount: '90.00', expense_date: '2026-11-01' }) })
  })

  it('exclui pela rota oficial e propaga falhas sem simular sucesso', async () => {
    const request = jest.fn().mockRejectedValue(new Error('Viagem encerrada'))
    await expect(new HttpExpenseService(api(request)).remove('e1')).rejects.toThrow('Viagem encerrada')
    expect(request).toHaveBeenCalledWith('/expenses/e1', { method: 'DELETE', authenticated: true })
  })

  it('lê comprovante com ticket temporário, sem chave na URL', async () => {
    const request = jest.fn().mockResolvedValue({ read_url: 'https://storage.example/private?signature=test' })
    await expect(new HttpReceiptUploader(api(request)).read('tenant/receipts/nota.jpg')).resolves.toContain('https://storage.example/')
    expect(request).toHaveBeenCalledWith('/uploads/receipts/read', { method: 'POST', authenticated: true, body: JSON.stringify({ object_key: 'tenant/receipts/nota.jpg' }) })
  })

  it('busca a próxima página e coloca abertas antes das encerradas', async () => {
    const request = jest.fn().mockResolvedValueOnce({ items: [{ id: 'old', origin_city: 'Recife', start_date: '2026-11-02', status: 'encerrada' }], total: 2 })
      .mockResolvedValueOnce({ items: [{ id: 'open', origin_city: 'Natal', start_date: '2026-10-01', status: 'aberta' }], total: 2 })
    const trips = await new HttpTripService(api(request)).list()
    expect(trips.map((trip) => trip.id)).toEqual(['open', 'old'])
    expect(request).toHaveBeenLastCalledWith('/trips?page=2&page_size=100', { authenticated: true })
  })
  it('filtra categorias inativas recebidas do tenant', async () => {
    const request = jest.fn().mockResolvedValue([
      { id: 'a', name: 'Alimentação', active: true },
      { id: 'b', name: 'Oculta', active: false },
    ])
    const service = new HttpExpenseService(api(request))
    await expect(service.listCategories()).resolves.toEqual([{ id: 'a', name: 'Alimentação', active: true }])
    expect(request).toHaveBeenCalledWith('/categories', { authenticated: true })
  })

  it('envia apenas dados da despesa, sem tenant nem imagem, e mapeia a resposta oficial', async () => {
    const request = jest.fn().mockResolvedValue({
      id: 'e1', policy_status: 'violacao', policy_reasons: ['Fora da política.'], ocr_status: 'pendente',
    })
    const service = new HttpExpenseService(api(request))
    await expect(service.create({
      tripId: 'trip/1', categoryId: 'cat', amount: '42.50', expenseDate: '2026-10-16', objectKey: 'private-key',
    })).resolves.toEqual({ id: 'e1', policyStatus: 'violacao', policyReasons: ['Fora da política.'], ocrStatus: 'pendente', status: 'registrada' })
    const [path, options] = request.mock.calls[0]
    expect(path).toBe('/trips/trip%2F1/expenses')
    expect(JSON.parse(options.body)).toEqual({
      category_id: 'cat', amount: '42.50', expense_date: '2026-10-16', object_key: 'private-key', has_receipt: true,
    })
    expect(options.authenticated).toBe(true)
  })

  it('não inventa resultado de política quando a API responde fora do contrato', async () => {
    const request = jest.fn().mockResolvedValue({ id: 'e1', policy_status: 'desconhecido', policy_reasons: [] })
    await expect(new HttpExpenseService(api(request)).create({
      tripId: 'trip', categoryId: 'cat', amount: '10.00', expenseDate: '2026-10-16',
    })).rejects.toThrow('resultado de política inválido')
  })

  it('pede URL pré-assinada e envia o arquivo diretamente, com headers assinados e progresso', async () => {
    const request = jest.fn().mockResolvedValue({
      upload_url: 'https://storage.example/private?signature=secret',
      object_key: 'tenant/receipts/1.jpg',
      expires_in: 300,
      required_headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '1200' },
    })
    const uploadAsync = jest.fn().mockResolvedValue({ status: 200 })
    const createUploadTask = jest.mocked(FileSystem.createUploadTask).mockImplementation((url, uri, options, callback) => {
      callback?.({ totalBytesSent: 600, totalBytesExpectedToSend: 1200 })
      return { uploadAsync } as unknown as FileSystem.UploadTask
    })
    const progress = jest.fn()
    await expect(new HttpReceiptUploader(api(request)).upload({
      uri: 'file:///receipt.jpg', contentType: 'image/jpeg', sizeBytes: 1200,
    }, progress)).resolves.toBe('tenant/receipts/1.jpg')
    expect(request).toHaveBeenCalledWith('/uploads/receipts', {
      method: 'POST', authenticated: true,
      body: JSON.stringify({ content_type: 'image/jpeg', size_bytes: 1200 }),
    })
    expect(createUploadTask).toHaveBeenCalledWith(
      'https://storage.example/private?signature=secret',
      'file:///receipt.jpg',
      expect.objectContaining({ httpMethod: 'PUT', headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '1200' } }),
      expect.any(Function),
    )
    expect(progress).toHaveBeenCalledWith(0.5)
    expect(progress).toHaveBeenCalledWith(1)
    createUploadTask.mockReset()
  })

  describe('HttpTripService', () => {
    it('processa lista em objeto paginado ({ items: [...] }) e filtra viagens válidas', async () => {
      const request = jest.fn().mockResolvedValue({
        items: [
          { id: 't1', origin_city: 'Curitiba', start_date: '2026-10-20', status: 'aberta' },
          { id: 't2', origin_city: 'São Paulo', start_date: '2026-10-22', status: 'encerrada' },
        ],
        page: 1,
        page_size: 20,
        total: 2,
      })
      const service = new HttpTripService(api(request))
      const result = await service.list()
      expect(result).toHaveLength(2)
      expect(result[0]!.origin_city).toBe('Curitiba')
      expect(result[1]!.origin_city).toBe('São Paulo')
      expect(request).toHaveBeenCalledWith('/trips?page=1&page_size=100', { authenticated: true })
    })

    it('processa lista em array direto e rejeita formato desconhecido', async () => {
      const request = jest.fn().mockResolvedValue([
        { id: 't1', origin_city: 'Florianópolis', start_date: '2026-10-21', status: 'aberta' },
      ])
      const service = new HttpTripService(api(request))
      const result = await service.list()
      expect(result).toHaveLength(1)
      expect(result[0]!.origin_city).toBe('Florianópolis')

      const invalidReq = jest.fn().mockResolvedValue('invalid')
      await expect(new HttpTripService(api(invalidReq)).list()).rejects.toThrow('formato inválido')
    })

    it('cria nova viagem chamando POST /trips com cidade e data de início (S4-12)', async () => {
      const request = jest.fn().mockResolvedValue({
        id: 't-new',
        origin_city: 'Belo Horizonte',
        start_date: '2026-10-25',
        status: 'aberta',
      })
      const service = new HttpTripService(api(request))
      const result = await service.create({ origin_city: 'Belo Horizonte', start_date: '2026-10-25' })
      expect(result.id).toBe('t-new')
      expect(result.origin_city).toBe('Belo Horizonte')
      expect(request).toHaveBeenCalledWith('/trips', {
        method: 'POST',
        authenticated: true,
        body: JSON.stringify({ origin_city: 'Belo Horizonte', start_date: '2026-10-25' }),
      })
    })

    it('rejeita criação com cidade vazia', async () => {
      const request = jest.fn()
      const service = new HttpTripService(api(request))
      await expect(service.create({ origin_city: '   ', start_date: '2026-10-25' })).rejects.toThrow('cidade de origem')
      expect(request).not.toHaveBeenCalled()
    })

    it('busca detalhes da viagem com totais e despesas (S4-15)', async () => {
      const detailData = {
        id: 't1',
        origin_city: 'Brasília',
        start_date: '2026-10-20',
        status: 'aberta',
        expenses: [
          {
            id: 'e1',
            category_id: 'c1',
            amount: '50.00',
            expense_date: '2026-10-21',
            policy_status: 'conforme',
            policy_reasons: [],
            ocr_status: 'pendente',
          },
        ],
        totals_by_category: [
          { category_id: 'c1', category_name: 'Alimentação', total: '50.00', expense_count: 1 },
        ],
        total: '50.00',
      }
      const request = jest.fn().mockResolvedValue(detailData)
      const service = new HttpTripService(api(request))
      const result = await service.get('t1')
      expect(result.origin_city).toBe('Brasília')
      expect(result.expenses).toHaveLength(1)
      expect(result.totals_by_category[0]!.category_name).toBe('Alimentação')
      expect(request).toHaveBeenCalledWith('/trips/t1', { authenticated: true })
    })

    it('encerra viagem chamando PATCH /trips/{id}/close com resumo (S4-15)', async () => {
      const closeData = {
        id: 't1',
        origin_city: 'Brasília',
        start_date: '2026-10-20',
        end_date: '2026-10-23',
        status: 'encerrada',
        summary: {
          total: '50.00',
          expense_count: 1,
          totals_by_category: [
            { category_id: 'c1', category_name: 'Alimentação', total: '50.00', expense_count: 1 },
          ],
          closed_at: '2026-10-23T18:00:00Z',
        },
      }
      const request = jest.fn().mockResolvedValue(closeData)
      const service = new HttpTripService(api(request))
      const result = await service.close('t1', '2026-10-23')
      expect(result.status).toBe('encerrada')
      expect(result.summary.total).toBe('50.00')
      expect(request).toHaveBeenCalledWith('/trips/t1/close', {
        method: 'PATCH',
        authenticated: true,
        body: JSON.stringify({ end_date: '2026-10-23' }),
      })
    })
  })
})
