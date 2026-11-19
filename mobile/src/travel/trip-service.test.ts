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
describe('detalhe da viagem (contrato ExpenseResponse)', () => {
  const expense = (overrides: Record<string, unknown>) => ({
    id: 'e1', trip_id: 't1', category_id: 'c1', amount: '10.00', expense_date: '2026-10-21',
    status: 'registrada', policy_status: 'conforme', policy_reasons: [], receipt: null, ...overrides,
  })
  const detail = (expenses: unknown[]) => ({ ...trip('t1'), expenses, totals_by_category: [], total: '10.00' })

  it('normaliza ocr_status ausente: usa o da nota ou null sem nota', async () => {
    const request = jest.fn().mockResolvedValue(detail([
      expense({ id: 'sem-nota' }),
      expense({ id: 'com-nota', receipt: { id: 'r1', object_key: 'k.jpg', ocr_status: 'erro' } }),
      expense({ id: 'raiz', ocr_status: 'concluido', receipt: { id: 'r2', object_key: 'k2.jpg', ocr_status: 'concluido' } }),
    ]))
    const result = await service(request).get('t1')
    expect(result.expenses.map((item) => [item.id, item.ocr_status])).toEqual([
      ['sem-nota', null], ['com-nota', 'erro'], ['raiz', 'concluido'],
    ])
  })

  it('rejeita detalhe sem a lista de despesas do contrato', async () => {
    await expect(service(jest.fn().mockResolvedValue(trip('t1'))).get('t1')).rejects.toThrow('formato inválido')
  })
})

it('interrompe paginação repetida em vez de entrar em loop', async () => {
  const request = jest.fn().mockResolvedValueOnce({ items: [trip('1')], page: 1, page_size: 1, total: 3 }).mockResolvedValueOnce({ items: [trip('1')], page: 2, page_size: 1, total: 3 })
  await expect(service(request).list()).rejects.toThrow('inconsistente')
  expect(request).toHaveBeenCalledTimes(2)
})
