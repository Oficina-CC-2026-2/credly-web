import * as FileSystem from 'expo-file-system/legacy'
import { MobileApiClient } from '../auth/api-client'
import { ExpenseSubmissionUncertainError, HttpExpenseService } from './expense-service'
import { ApiError, ApiUnavailableError } from '../auth/errors'
import { HttpReceiptUploader } from './receipt-service'

jest.mock('expo-file-system/legacy', () => ({
  createUploadTask: jest.fn(),
  FileSystemUploadType: { BINARY_CONTENT: 0 },
}))

function api(request: jest.Mock) {
  return { request } as unknown as MobileApiClient
}

describe('contratos de viagens e despesas', () => {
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
    })).resolves.toEqual({ id: 'e1', policyStatus: 'violacao', policyReasons: ['Fora da política.'], ocrStatus: 'pendente' })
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
    })).rejects.toBeInstanceOf(ExpenseSubmissionUncertainError)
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
})

const input = { tripId: 'trip', categoryId: 'cat', amount: '10.00', expenseDate: '2026-10-16' }
it('não repete criação de despesa quando a resposta é ambígua', async () => {
  const request = jest.fn().mockRejectedValue(new ApiUnavailableError())
  await expect(new HttpExpenseService(api(request)).create(input)).rejects.toBeInstanceOf(ExpenseSubmissionUncertainError)
  expect(request).toHaveBeenCalledTimes(1)
})
it('propaga validação para permitir corrigir o formulário', async () => {
  const request = jest.fn().mockRejectedValue(new ApiError('Categoria inválida', 422))
  await expect(new HttpExpenseService(api(request)).create(input)).rejects.toThrow('Categoria inválida')
})
it('pede ticket novo após falha e só devolve chave após sucesso', async () => {
  const request = jest.fn().mockResolvedValueOnce({ upload_url: 'https://storage.test/1', object_key: 'key1', required_headers: {} }).mockResolvedValueOnce({ upload_url: 'https://storage.test/2', object_key: 'key2', required_headers: {} })
  jest.mocked(FileSystem.createUploadTask).mockReturnValueOnce({ uploadAsync: jest.fn().mockRejectedValue(new Error('https://storage.test/private-signature')) } as unknown as FileSystem.UploadTask).mockReturnValueOnce({ uploadAsync: jest.fn().mockResolvedValue({ status: 200 }) } as unknown as FileSystem.UploadTask)
  const uploader = new HttpReceiptUploader(api(request))
  const receipt = { uri: 'file:///r.jpg', contentType: 'image/jpeg' as const, sizeBytes: 100 }
  await expect(uploader.upload(receipt, jest.fn())).rejects.toThrow('Confira a conexão')
  await expect(uploader.upload(receipt, jest.fn())).resolves.toBe('key2')
  expect(request).toHaveBeenCalledTimes(2)
})
it('não solicita ticket para arquivo vazio ou acima do limite', async () => {
  const request = jest.fn()
  const uploader = new HttpReceiptUploader(api(request))
  for (const sizeBytes of [0, 10 * 1024 * 1024 + 1]) await expect(uploader.upload({ uri: 'file:///r.jpg', contentType: 'image/jpeg', sizeBytes }, jest.fn())).rejects.toThrow('Nota inválida')
  expect(request).not.toHaveBeenCalled()
})
