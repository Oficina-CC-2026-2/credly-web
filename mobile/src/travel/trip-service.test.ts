import { MobileApiClient } from '../auth/api-client'
import { HttpTripService } from './trip-service'
const trip = (id: string, status = 'aberta') => ({ id, origin_city: 'Brasília', start_date: '2026-10-16', status })
const service = (request: jest.Mock) => new HttpTripService({ request } as unknown as MobileApiClient)
it('busca páginas posteriores mesmo se a primeira tiver só viagens encerradas', async () => {
  const request = jest.fn().mockResolvedValueOnce({ items: [trip('1', 'encerrada')], page: 1, page_size: 1, total: 2 }).mockResolvedValueOnce({ items: [trip('2')], page: 2, page_size: 1, total: 2 })
  await expect(service(request).list()).resolves.toEqual([trip('2'), trip('1', 'encerrada')])
  expect(request.mock.calls.map(([path]) => path)).toEqual(['/trips?page=1&page_size=100', '/trips?page=2&page_size=100'])
})
it('aceita página vazia e rejeita erro de contrato', async () => {
  await expect(service(jest.fn().mockResolvedValue({ items: [], page: 1, page_size: 100, total: 0 })).list()).resolves.toEqual([])
  await expect(service(jest.fn().mockResolvedValue({ items: 'x', total: 1 })).list()).rejects.toThrow('formato inválido')
})
it('interrompe paginação repetida em vez de entrar em loop', async () => {
  const request = jest.fn().mockResolvedValueOnce({ items: [trip('1')], page: 1, page_size: 1, total: 3 }).mockResolvedValueOnce({ items: [trip('1')], page: 2, page_size: 1, total: 3 })
  await expect(service(request).list()).rejects.toThrow('inconsistente')
  expect(request).toHaveBeenCalledTimes(2)
})
