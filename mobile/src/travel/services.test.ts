import * as FileSystem from 'expo-file-system/legacy'
import { MobileApiClient } from '../auth/api-client'
import {
  ApiError, ApiUnavailableError, classifyExpenseError, DuplicateReceiptError, FutureExpenseDateError, InvalidReceiptError,
  isTransientError,
} from '../auth/errors'
import { HttpExpenseService } from './expense-service'
import type { PreparedReceipt } from './receipt-media'
import { HttpReceiptUploader } from './receipt-service'
import { HttpTripService, tripIdempotencyWired } from './trip-service'

jest.mock('expo-file-system/legacy', () => ({
  createUploadTask: jest.fn(),
  FileSystemUploadType: { BINARY_CONTENT: 0 },
}))

function api(request: jest.Mock) {
  return { request } as unknown as MobileApiClient
}

describe('recusas de despesa que a API descreve só em `detail`', () => {
  const input = { tripId: 't1', categoryId: 'c1', amount: '10.00', expenseDate: '2026-11-01' }

  it('409 "Comprovante duplicado" vira DuplicateReceiptError, que não é falha transitória', async () => {
    const request = jest.fn().mockRejectedValue(new ApiError('Comprovante duplicado', 409))
    const failure = await new HttpExpenseService(api(request)).create({ ...input, objectKey: 'k.jpg' }).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(DuplicateReceiptError)
    expect(failure).toMatchObject({ status: 409, message: 'Esta nota fiscal já foi usada em outra despesa da empresa.' })
    expect(isTransientError(failure)).toBe(false)
  })

  it('422 "Data da despesa não pode estar no futuro" vira FutureExpenseDateError na criação e na edição', async () => {
    const request = jest.fn().mockRejectedValue(new ApiError('Data da despesa não pode estar no futuro', 422))
    const service = new HttpExpenseService(api(request))
    await expect(service.create(input)).rejects.toBeInstanceOf(FutureExpenseDateError)
    await expect(service.update('e1', input)).rejects.toBeInstanceOf(FutureExpenseDateError)
    await expect(service.create(input)).rejects.toThrow('o servidor usa o dia de Brasília')
  })

  it('não mexe em nenhum outro erro (409 de outra causa, 422 de validação, rede, erros já tipados)', async () => {
    const other = [
      new ApiError('A viagem já foi encerrada.', 409),
      new ApiError('amount: valor deve ser maior que zero', 422),
      new ApiError('Comprovante duplicado', 500),
      new ApiUnavailableError(),
      new InvalidReceiptError('x'),
      new Error('qualquer'),
    ]
    for (const error of other) expect(classifyExpenseError(error)).toBe(error)
    expect(classifyExpenseError('texto')).toBe('texto')
  })

  it('reconhece o texto sem diferenciar caixa e acentuação do 422', () => {
    expect(classifyExpenseError(new ApiError('DATA DA DESPESA NAO PODE ESTAR NO FUTURO', 422))).toBeInstanceOf(FutureExpenseDateError)
    expect(classifyExpenseError(new ApiError('comprovante DUPLICADO', 409))).toBeInstanceOf(DuplicateReceiptError)
  })

  it('a edição devolve revisao_aprovador quando a despesa já tinha sido lida pela nota', async () => {
    const request = jest.fn().mockResolvedValue({
      id: 'e1', policy_status: 'conforme', policy_reasons: [], ocr_status: 'concluido', status: 'revisao_aprovador',
    })
    const result = await new HttpExpenseService(api(request)).update('e1', input)
    expect(result.status).toBe('revisao_aprovador')
  })
})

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

  it('pede URL pré-assinada, envia o arquivo diretamente e confirma o envio, com progresso', async () => {
    const request = jest.fn()
      .mockResolvedValueOnce({
        upload_url: 'https://storage.example/private?signature=secret',
        object_key: 'tenant/receipts/1.jpg',
        expires_in: 300,
        required_headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '1200' },
      })
      .mockResolvedValueOnce({ object_key: 'tenant/receipts/1.jpg', content_type: 'image/jpeg', size_bytes: 1200 })
    const uploadAsync = jest.fn().mockResolvedValue({ status: 200 })
    const createUploadTask = jest.mocked(FileSystem.createUploadTask).mockImplementation((url, uri, options, callback) => {
      callback?.({ totalBytesSent: 600, totalBytesExpectedToSend: 1200 })
      return { uploadAsync } as unknown as FileSystem.UploadTask
    })
    const progress = jest.fn()
    await expect(new HttpReceiptUploader(api(request)).upload({
      uri: 'file:///receipt.jpg', contentType: 'image/jpeg', sizeBytes: 1200,
    }, progress)).resolves.toBe('tenant/receipts/1.jpg')
    expect(request).toHaveBeenNthCalledWith(1, '/uploads/receipts', {
      method: 'POST', authenticated: true,
      body: JSON.stringify({ content_type: 'image/jpeg', size_bytes: 1200 }),
    })
    expect(createUploadTask).toHaveBeenCalledWith(
      'https://storage.example/private?signature=secret',
      'file:///receipt.jpg',
      expect.objectContaining({ httpMethod: 'PUT', headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '1200' } }),
      expect.any(Function),
    )
    // Regressão (confirmação do comprovante): depois do PUT o app pede ao servidor para conferir o conteúdo.
    expect(request).toHaveBeenNthCalledWith(2, '/uploads/receipts/confirm', {
      method: 'POST', authenticated: true,
      body: JSON.stringify({ object_key: 'tenant/receipts/1.jpg' }),
    })
    expect(request).toHaveBeenCalledTimes(2)
    expect(uploadAsync.mock.invocationCallOrder[0]!).toBeLessThan(request.mock.invocationCallOrder[1]!)
    expect(progress).toHaveBeenCalledWith(0.5)
    expect(progress).toHaveBeenLastCalledWith(1)
    createUploadTask.mockReset()
  })

  // A fila offline só reenvia sozinha o que `isTransientError` aceita: falha no PUT da nota é falha de
  // caminho (rede, assinatura expirada), nunca recusa definitiva da despesa.
  it.each([
    ['o PUT da nota falha na rede', () => ({ uploadAsync: jest.fn().mockRejectedValue(new Error('Network request failed: https://storage.example/private?signature=secret')) })],
    ['o storage recusa o PUT com 403', () => ({ uploadAsync: jest.fn().mockResolvedValue({ status: 403 }) })],
  ])('quando %s, sinaliza indisponibilidade (reenviável) sem vazar a URL assinada', async (_name, task) => {
    const request = jest.fn().mockResolvedValue({
      upload_url: 'https://storage.example/private?signature=secret', object_key: 'tenant/receipts/1.jpg',
      expires_in: 300, required_headers: { 'Content-Type': 'image/jpeg' },
    })
    jest.mocked(FileSystem.createUploadTask).mockReturnValue(task() as unknown as FileSystem.UploadTask)

    const failure = await new HttpReceiptUploader(api(request))
      .upload({ uri: 'file:///receipt.jpg', contentType: 'image/jpeg', sizeBytes: 1200 }, jest.fn())
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(ApiUnavailableError)
    expect(isTransientError(failure)).toBe(true)
    expect((failure as Error).message).not.toContain('signature')
  })

  describe('confirmação do comprovante (POST /uploads/receipts/confirm)', () => {
    const ticket = {
      upload_url: 'https://storage.example/private?signature=secret', object_key: 'tenant/receipts/1.jpg',
      expires_in: 300, required_headers: { 'Content-Type': 'image/jpeg' },
    }
    const photo: PreparedReceipt = { uri: 'file:///receipt.jpg', contentType: 'image/jpeg', sizeBytes: 1200 }

    function uploaderWhoseConfirmFails(failure: unknown) {
      const request = jest.fn().mockResolvedValueOnce(ticket).mockRejectedValueOnce(failure)
      jest.mocked(FileSystem.createUploadTask).mockReturnValue(
        { uploadAsync: jest.fn().mockResolvedValue({ status: 200 }) } as unknown as FileSystem.UploadTask,
      )
      return { request, uploader: new HttpReceiptUploader(api(request)) }
    }

    it('422 (conteúdo não bate com o tipo) vira erro de validação que pede outra foto, não falha de envio', async () => {
      const { uploader } = uploaderWhoseConfirmFails(
        new ApiError('Conteúdo do arquivo não corresponde ao formato declarado', 422),
      )
      const progress = jest.fn()

      const failure = await uploader.upload(photo, progress).catch((error: unknown) => error)

      expect(failure).toBeInstanceOf(InvalidReceiptError)
      expect(failure).toBeInstanceOf(ApiError)
      expect((failure as ApiError).status).toBe(422)
      expect((failure as Error).message).toContain('Tire ou escolha outra foto')
      expect((failure as Error).message).toContain('Conteúdo do arquivo não corresponde ao formato declarado')
      expect(failure).not.toBeInstanceOf(ApiUnavailableError)
      expect(isTransientError(failure)).toBe(false)
      // A nota recusada não pode aparecer como enviada.
      expect(progress).not.toHaveBeenCalledWith(1)
    })

    it('404 (objeto não encontrado no armazenamento) pede novo envio, sem ser falha de rede', async () => {
      const { uploader } = uploaderWhoseConfirmFails(new ApiError('Nota não encontrada', 404))

      const failure = await uploader.upload(photo, jest.fn()).catch((error: unknown) => error)

      expect(failure).toBeInstanceOf(ApiError)
      expect(failure).not.toBeInstanceOf(InvalidReceiptError)
      expect((failure as ApiError).status).toBe(404)
      expect((failure as Error).message).toContain('Tente enviar novamente')
      expect(isTransientError(failure)).toBe(false)
    })

    it.each([
      ['armazenamento indisponível (503)', new ApiError('Armazenamento de notas indisponível', 503)],
      ['rede fora', new ApiUnavailableError()],
    ])('%s continua sendo falha reenviável', async (_name, error) => {
      const { uploader } = uploaderWhoseConfirmFails(error)

      const failure = await uploader.upload(photo, jest.fn()).catch((reason: unknown) => reason)

      expect(failure).toBe(error)
      expect(isTransientError(failure)).toBe(true)
    })

    it('não confirma quando o PUT da nota falhou', async () => {
      const request = jest.fn().mockResolvedValueOnce(ticket)
      jest.mocked(FileSystem.createUploadTask).mockReturnValue(
        { uploadAsync: jest.fn().mockResolvedValue({ status: 403 }) } as unknown as FileSystem.UploadTask,
      )

      await expect(new HttpReceiptUploader(api(request)).upload(photo, jest.fn())).rejects.toBeInstanceOf(ApiUnavailableError)

      expect(request).toHaveBeenCalledTimes(1)
      expect(request).not.toHaveBeenCalledWith('/uploads/receipts/confirm', expect.anything())
    })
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

    it('envia idempotency_key em POST /trips quando a fila ou a tela passam a chave', async () => {
      expect(tripIdempotencyWired).toBe(true)
      const request = jest.fn().mockResolvedValue({ id: 't-new', origin_city: 'Belo Horizonte', start_date: '2026-10-25', status: 'aberta' })
      await new HttpTripService(api(request)).create({
        origin_city: 'Belo Horizonte', start_date: '2026-10-25', idempotencyKey: '7a7e94cc-b2ec-4aac-91d8-a8a7247d6871',
      })
      expect(request).toHaveBeenCalledWith('/trips', {
        method: 'POST',
        authenticated: true,
        body: JSON.stringify({
          origin_city: 'Belo Horizonte', start_date: '2026-10-25', idempotency_key: '7a7e94cc-b2ec-4aac-91d8-a8a7247d6871',
        }),
      })
    })

    it('não envia idempotency_key em POST /trips quando nenhuma chave é passada', async () => {
      const request = jest.fn().mockResolvedValue({ id: 't-new', origin_city: 'Belo Horizonte', start_date: '2026-10-25', status: 'aberta' })
      await new HttpTripService(api(request)).create({ origin_city: 'Belo Horizonte', start_date: '2026-10-25' })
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
