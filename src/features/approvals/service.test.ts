import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from '../auth/services/api-client'
import { ApiError } from '../auth/services/auth-errors'
import { ApprovalService } from './service'

function service(request: ReturnType<typeof vi.fn>) {
  return new ApprovalService({ request } as unknown as ApiClient)
}

describe('contratos de aprovação', () => {
  it('consome todas as páginas sem aceitar tenant fornecido pela interface', async () => {
    const request = vi.fn().mockResolvedValueOnce({ items: [{ id: '1' }], total: 2 }).mockResolvedValueOnce({ items: [{ id: '2' }], total: 2 })
    expect(await service(request).list()).toHaveLength(2)
    expect(request.mock.calls).toEqual([
      ['/trips?page=1&page_size=100', { authenticated: true }],
      ['/trips?page=2&page_size=100', { authenticated: true }],
    ])
  })

  it('exige motivo e envia rejeição no contrato do PR S5-08', async () => {
    const request = vi.fn().mockResolvedValue({ status: 'rejeitada' })
    const client = service(request)
    await expect(client.decide('trips', 'trip/1', 'reject', '  ')).rejects.toThrow('motivo')
    expect(request).not.toHaveBeenCalled()
    await client.decide('trips', 'trip/1', 'reject', ' Nota ilegível ')
    expect(request).toHaveBeenCalledWith('/trips/trip%2F1/reject', {
      method: 'POST', authenticated: true, body: JSON.stringify({ reason: 'Nota ilegível' }),
    })
  })

  it('expõe indisponibilidade da aprovação sem simular sucesso', async () => {
    const request = vi.fn().mockRejectedValue(new ApiError('Not Found', 404))
    await expect(service(request).decide('expenses', '1', 'approve')).rejects.toThrow('decisão não foi salva')
  })

  it('solicita leitura privada por POST sem colocar a chave na URL', async () => {
    const request = vi.fn().mockResolvedValue({ read_url: 'https://storage.example/private' })
    expect(await service(request).readReceipt('tenant/receipts/nota.jpg')).toBe('https://storage.example/private')
    expect(request).toHaveBeenCalledWith('/uploads/receipts/read', {
      method: 'POST', authenticated: true, body: JSON.stringify({ object_key: 'tenant/receipts/nota.jpg' }),
    })
  })
})
