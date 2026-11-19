import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../auth/services/auth-errors'
import { HttpApprovalService } from './approval-service'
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
  it('lista as viagens do tenant em páginas de 100 e converte para o modelo da tela', async () => {
    const request = vi.fn().mockResolvedValue({ items: [tripDto], page: 1, page_size: 100, total: 1 })
    const trips = await new HttpApprovalService({ request }).listTrips()

    expect(request).toHaveBeenCalledWith('/trips?page=1&page_size=100', { authenticated: true })
    expect(trips).toEqual([{
      id: 'trip-1', tenantId: 'tenant-1', userId: 'user-2', originCity: 'Brasília',
      startDate: '2026-10-20', endDate: '2026-10-24', status: 'aguardando_aprovacao',
    }])
  })

  it('percorre todas as páginas de GET /trips', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ items: [tripDto, { ...tripDto, id: 'trip-2' }], page: 1, page_size: 100, total: 3 })
      .mockResolvedValueOnce({ items: [{ ...tripDto, id: 'trip-3' }], page: 2, page_size: 100, total: 3 })
    const trips = await new HttpApprovalService({ request }).listTrips()

    expect(trips.map((trip) => trip.id)).toEqual(['trip-1', 'trip-2', 'trip-3'])
    expect(request).toHaveBeenNthCalledWith(2, '/trips?page=2&page_size=100', { authenticated: true })
  })

  it('não repete viagem que mudou de página entre as requisições', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ items: [tripDto, { ...tripDto, id: 'trip-2' }], page: 1, page_size: 100, total: 3 })
      .mockResolvedValueOnce({ items: [{ ...tripDto, id: 'trip-2' }, { ...tripDto, id: 'trip-3' }], page: 2, page_size: 100, total: 3 })
    const trips = await new HttpApprovalService({ request }).listTrips()

    expect(trips.map((trip) => trip.id)).toEqual(['trip-1', 'trip-2', 'trip-3'])
  })

  it('para quando uma página volta vazia', async () => {
    const request = vi.fn().mockResolvedValue({ items: [], page: 1, page_size: 100, total: 5 })
    expect(await new HttpApprovalService({ request }).listTrips()).toEqual([])
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('não fica em laço se o backend ignorar a página pedida', async () => {
    const request = vi.fn().mockResolvedValue({ items: [tripDto, { ...tripDto, id: 'trip-2' }], page: 1, page_size: 100, total: 5 })
    const trips = await new HttpApprovalService({ request }).listTrips()

    expect(trips.map((trip) => trip.id)).toEqual(['trip-1', 'trip-2'])
    expect(request.mock.calls.length).toBeLessThanOrEqual(2)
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
      { id: 'exp-1', date: '2026-10-20', categoryName: 'Hospedagem', amount: '1250.00', policyStatus: 'conforme', policyReasons: [] },
      { id: 'exp-2', date: '2026-10-21', categoryName: 'Sem categoria', amount: '85.40', policyStatus: 'alerta', policyReasons: ['Acima do limite'] },
    ])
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

describe('tela de revisão da viagem e indicadores (mesmo serviço do quadro)', () => {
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

  it('pede o dashboard agregado com o período em AAAA-MM e sem tenant na query (S6-06)', async () => {
    const request = vi.fn().mockResolvedValue({})
    const service = new HttpApprovalService({ request })
    await service.getManagerDashboard()
    await service.getManagerDashboard('2026-06', '2026-11')
    await service.getManagerDashboard('', '2026-11')
    expect(request.mock.calls).toEqual([
      ['/analytics/dashboard', { authenticated: true }],
      ['/analytics/dashboard?from=2026-06&to=2026-11', { authenticated: true }],
      ['/analytics/dashboard?to=2026-11', { authenticated: true }],
    ])
  })
})
