import { describe, expect, it, vi } from 'vitest'
import { exportQuery, HttpPaymentService, validateExportOptions } from './payment-service'
import { brasiliaLocalToIso, nowBrasiliaLocal } from './format'
import { defaultExportOptions, type BatchDto, type ExportOptions, type TripPaymentDto } from './types'

const tripDto = (overrides: Partial<TripPaymentDto> = {}): TripPaymentDto => ({
  trip_id: 't1', owner_id: 'u1', owner_name: 'Colaborador Um', origin_city: 'Brasília', total: '150.50',
  approved_at: '2026-11-10T12:00:00Z', approved_by_user_id: 'g1', approved_by_name: 'Gestor Ana',
  payment_status: 'pendente', batch_id: null, batch_status: null, paid_at: null, payment_reference: null,
  paid_by_user_id: null, paid_by_name: null, failure_reason: null, ...overrides,
})

const batchDto = (overrides: Partial<BatchDto> = {}): BatchDto => ({
  id: 'b1', status: 'em_lote', created_by_user_id: 'f1', created_by_name: 'Financeiro Fabi', created_at: '2026-12-09T23:17:38.980455Z',
  total: '150.50', paid_at: null, payment_reference: null, paid_by_user_id: null, paid_by_name: null, failed_at: null, failure_reason: null,
  trips: [{ trip_id: 't1', owner_id: 'u1', owner_name: 'Colaborador Um', origin_city: 'Brasília', amount: '150.50', approved_at: null, approved_by_user_id: null, payment_status: 'em_lote' }],
  ...overrides,
})

function makeApi(request = vi.fn(), download = vi.fn()) {
  return { api: { request, download } as never, request, download }
}

const range: ExportOptions = { ...defaultExportOptions, startDate: '2026-11-01', endDate: '2026-11-30' }

describe('HttpPaymentService', () => {
  it('lista as viagens aprovadas com a situação de pagamento', async () => {
    const { api, request } = makeApi(vi.fn().mockResolvedValue({ items: [tripDto()], page: 1, page_size: 20, total: 1 }))
    const page = await new HttpPaymentService(api).listTrips({ paymentStatus: 'pendente' })

    expect(request).toHaveBeenCalledWith('/payments/trips?page=1&page_size=20&payment_status=pendente', { authenticated: true })
    expect(page).toMatchObject({ page: 1, pageSize: 20, total: 1 })
    expect(page.items[0]).toMatchObject({ tripId: 't1', ownerName: 'Colaborador Um', paymentStatus: 'pendente', total: '150.50', approvedByName: 'Gestor Ana' })
  })

  it('monta o índice de situação percorrendo as páginas até o total', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ items: [tripDto({ trip_id: 'a' })], page: 1, page_size: 1, total: 2 })
      .mockResolvedValueOnce({ items: [tripDto({ trip_id: 'b', payment_status: 'paga' })], page: 2, page_size: 1, total: 2 })
    const { api } = makeApi(request)
    const index = await new HttpPaymentService(api).loadPaymentIndex()

    expect([...index.keys()]).toEqual(['a', 'b'])
    expect(index.get('b')?.paymentStatus).toBe('paga')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('cria o lote sem repetir viagens e recusa lote vazio ou grande demais', async () => {
    const { api, request } = makeApi(vi.fn().mockResolvedValue(batchDto()))
    const service = new HttpPaymentService(api)

    const batch = await service.createBatch(['t1', 't1'])
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ trip_ids: ['t1'] })
    expect(request.mock.calls[0][0]).toBe('/payments/batches')
    expect(batch).toMatchObject({ id: 'b1', status: 'em_lote', total: '150.50' })
    expect(batch.trips[0]).toMatchObject({ tripId: 't1', amount: '150.50' })
    await expect(service.createBatch([])).rejects.toThrow('Selecione ao menos uma viagem')
    await expect(service.createBatch(Array.from({ length: 101 }, (_, i) => `t${i}`))).rejects.toThrow('no máximo 100')
  })

  it('marca como pago com referência e data; a referência é obrigatória', async () => {
    const { api, request } = makeApi(vi.fn().mockResolvedValue(batchDto({ status: 'paga', payment_reference: 'PIX-1' })))
    const service = new HttpPaymentService(api)

    await service.markPaid('b1', { reference: '  PIX-1 ', paidAt: '2026-12-09T14:30:00-03:00' })
    expect(request.mock.calls[0][0]).toBe('/payments/batches/b1/paid')
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ reference: 'PIX-1', paid_at: '2026-12-09T14:30:00-03:00' })
    await expect(service.markPaid('b1', { reference: '   ' })).rejects.toThrow('referência')
    await service.markPaid('b1', { reference: 'PIX-2' })
    expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ reference: 'PIX-2' })
  })

  it('marca como falho com o motivo', async () => {
    const { api, request } = makeApi(vi.fn().mockResolvedValue(batchDto({ status: 'falhou', failure_reason: 'Banco rejeitou' })))
    const service = new HttpPaymentService(api)

    expect(await service.markFailed('b1', ' Banco rejeitou ')).toMatchObject({ status: 'falhou', failureReason: 'Banco rejeitou' })
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ reason: 'Banco rejeitou' })
    await expect(service.markFailed('b1', '')).rejects.toThrow('motivo')
  })

  it('exporta com as opções do CSV e baixa o arquivo', async () => {
    const file = { blob: new Blob(['x']), filename: 'despesas.csv', contentType: 'text/csv' }
    const { api, download } = makeApi(vi.fn(), vi.fn().mockResolvedValue(file))

    expect(await new HttpPaymentService(api).exportAccounting({ ...range, separator: ',', decimalSeparator: '.', bom: false, paymentStatus: 'paga' })).toBe(file)
    expect(download.mock.calls[0][0]).toBe('/payments/accounting-export?start_date=2026-11-01&end_date=2026-11-30&format=csv&separator=%2C&decimal_separator=.&bom=false&payment_status=paga')
  })
})

describe('opções da exportação', () => {
  it('JSON não envia separador, decimal nem BOM', () => {
    expect(exportQuery({ ...range, format: 'json' })).toBe('start_date=2026-11-01&end_date=2026-11-30&format=json')
  })

  it.each([
    [{ startDate: '' }, 'Informe o período'],
    [{ startDate: '2026-12-01' }, 'não pode ser depois'],
    [{ separator: '' }, 'exatamente um caractere'],
    [{ separator: ';;' }, 'exatamente um caractere'],
    [{ separator: 'a' }, 'letra, número, aspas'],
    [{ separator: '1' }, 'letra, número, aspas'],
    [{ separator: '"' }, 'letra, número, aspas'],
    [{ separator: ',', decimalSeparator: ',' as const }, 'igual ao separador decimal'],
  ])('recusa %j', (override, message) => {
    expect(validateExportOptions({ ...range, ...override })).toContain(message)
  })

  it('aceita o padrão pt-BR, tab e barra vertical', () => {
    expect(validateExportOptions(range)).toBeNull()
    expect(validateExportOptions({ ...range, separator: '\t' })).toBeNull()
    expect(validateExportOptions({ ...range, separator: '|' })).toBeNull()
  })

  it('JSON ignora a validação do separador', () => {
    expect(validateExportOptions({ ...range, format: 'json', separator: 'abc' })).toBeNull()
  })
})

describe('data do pagamento', () => {
  it('converte a data local de Brasília para ISO com fuso', () => {
    expect(brasiliaLocalToIso('2026-12-09T14:30')).toBe('2026-12-09T14:30:00-03:00')
    expect(() => brasiliaLocalToIso('')).toThrow('data e a hora')
  })

  it('o limite máximo do campo é agora em Brasília', () => {
    expect(nowBrasiliaLocal(new Date('2026-12-10T01:30:00Z'))).toBe('2026-12-09T22:30')
  })
})
