import { MobileApiClient } from '../auth/api-client'
import { HttpExpenseService, newIdempotencyKey } from './expense-service'
import { closeSuccessText, lockedTripNotice, TRIP_STATUS_LABELS, tripStatusLabel } from './trip-status'
import { HttpTripService, type TripStatus } from './trip-service'

function api(request: jest.Mock) {
  return { request } as unknown as MobileApiClient
}

describe('rótulos de status da viagem (A5)', () => {
  it.each<[TripStatus, string]>([
    ['aberta', 'Aberta'],
    ['aguardando_aprovacao', 'Aguardando aprovação'],
    ['aprovada', 'Aprovada'],
    ['rejeitada', 'Rejeitada'],
    ['encerrada', 'Encerrada'],
  ])('%s → %s', (status, label) => {
    expect(tripStatusLabel(status)).toBe(label)
  })

  it('cobre todos os valores do enum TripStatus do backend', () => {
    expect(Object.keys(TRIP_STATUS_LABELS).sort()).toEqual(
      ['aberta', 'aguardando_aprovacao', 'aprovada', 'encerrada', 'rejeitada'],
    )
  })

  it('mostra o valor cru quando o backend publicar um status novo', () => {
    expect(tripStatusLabel('paga')).toBe('paga')
  })

  it('explica a viagem travada conforme o status', () => {
    expect(lockedTripNotice('aguardando_aprovacao')).toMatch(/aguarda a decisão do gestor/)
    expect(lockedTripNotice('aprovada')).toMatch(/aprovada/)
    expect(lockedTripNotice('rejeitada')).toMatch(/Reabra a viagem/)
    expect(lockedTripNotice('encerrada')).toBe('Esta viagem está encerrada (somente leitura).')
  })

  it('diz que fechar a viagem a envia para aprovação', () => {
    expect(closeSuccessText('aguardando_aprovacao')).toMatch(/enviada para aprovação/)
    expect(closeSuccessText('encerrada')).toMatch(/encerrada com sucesso/)
  })
})

describe('reabertura da viagem rejeitada (B3)', () => {
  it('chama POST /trips/{id}/reopen e devolve a viagem aberta', async () => {
    const request = jest.fn().mockResolvedValue({ id: 't/1', origin_city: 'Recife', start_date: '2026-10-20', status: 'aberta', rejection_reason: 'Sem nota' })

    const trip = await new HttpTripService(api(request)).reopen('t/1')

    expect(request).toHaveBeenCalledWith('/trips/t%2F1/reopen', { method: 'POST', authenticated: true })
    expect(trip).toMatchObject({ status: 'aberta', rejection_reason: 'Sem nota' })
  })

  it('não confirma a reabertura quando a API devolve outro status', async () => {
    const request = jest.fn().mockResolvedValue({ id: 't1', origin_city: 'Recife', start_date: '2026-10-20', status: 'rejeitada' })

    await expect(new HttpTripService(api(request)).reopen('t1')).rejects.toThrow('não confirmou a reabertura')
  })

  it('propaga o erro do backend (409, 403, 503)', async () => {
    const request = jest.fn().mockRejectedValue(new Error('Apenas viagens rejeitadas podem ser reabertas'))

    await expect(new HttpTripService(api(request)).reopen('t1')).rejects.toThrow('Apenas viagens rejeitadas podem ser reabertas')
  })
})

describe('idempotency_key ao registrar despesa (D10)', () => {
  it('gera UUID v4 diferentes a cada chamada', () => {
    const first = newIdempotencyKey()
    const second = newIdempotencyKey()

    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(second).not.toBe(first)
  })

  it('envia a chave no corpo da criação e a omite quando não informada', async () => {
    const request = jest.fn().mockResolvedValue({ id: 'e1', policy_status: 'conforme', policy_reasons: [] })
    const service = new HttpExpenseService(api(request))
    const base = { tripId: 't1', categoryId: 'c1', amount: '10.00', expenseDate: '2026-10-21' }

    await service.create({ ...base, idempotencyKey: '550e8400-e29b-41d4-a716-446655440000' })
    await service.create(base)

    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
      category_id: 'c1', amount: '10.00', expense_date: '2026-10-21',
      idempotency_key: '550e8400-e29b-41d4-a716-446655440000', has_receipt: false,
    })
    expect(JSON.parse(request.mock.calls[1][1].body)).not.toHaveProperty('idempotency_key')
  })
})
