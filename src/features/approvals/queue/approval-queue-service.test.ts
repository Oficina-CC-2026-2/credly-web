import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from '../../auth/services/api-client'
import { HttpApprovalQueueService } from './approval-queue-service'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serviceWith(responder: () => Response) {
  const fetcher = vi.fn<typeof fetch>(async () => responder())
  return { fetcher, service: new HttpApprovalQueueService(new ApiClient('/api', fetcher as typeof fetch)) }
}

const tripDto = (id: string, status = 'aprovada') => ({
  id, tenant_id: 't1', user_id: 'u1', origin_city: 'Brasília', start_date: '2026-10-20', end_date: '2026-10-24', status,
})

const queueBody = {
  items: [
    { ...tripDto('trip-1', 'aguardando_aprovacao'), expense_count: 3, total: '320.50', compliant: true, noncompliance_reason: null },
    { ...tripDto('trip-2', 'aguardando_aprovacao'), expense_count: 1, total: '900.00', compliant: false, noncompliance_reason: 'Hospedagem acima do limite' },
    {
      ...tripDto('trip-3', 'aguardando_aprovacao'), expense_count: 1, total: '1500.00', compliant: false,
      noncompliance_reason: 'Há despesa com correção manual do colaborador',
      antifraud: { requires_approver_review: true, expenses_to_review: 1, corrected_expenses: 1, risk_alert_count: 2 },
    },
  ],
  page: 1, page_size: 20, total: 3,
}

describe('HttpApprovalQueueService', () => {
  it('lê a fila de GET /approvals/trips e mapeia conformidade e total', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(queueBody))

    const page = await service.listQueue()

    expect(String(fetcher.mock.calls[0]?.[0])).toBe('/api/approvals/trips?page=1&page_size=20')
    expect(page.total).toBe(3)
    expect(page.items[0]).toMatchObject({ id: 'trip-1', expenseCount: 3, total: '320.50', compliant: true, noncomplianceReason: null })
    expect(page.items[1]).toMatchObject({ compliant: false, noncomplianceReason: 'Hospedagem acima do limite' })
  })

  it('mapeia o resumo antifraude de cada viagem; sem o campo (servidor antigo) o risco é nulo', async () => {
    const { service } = serviceWith(() => jsonResponse(queueBody))

    const page = await service.listQueue()

    expect(page.items[0]?.risk).toBeNull()
    expect(page.items[2]).toMatchObject({
      compliant: false,
      noncomplianceReason: 'Há despesa com correção manual do colaborador',
      risk: { requiresReview: true, expensesToReview: 1, correctedExpenses: 1, alertCount: 2 },
    })
  })

  it('envia compliant_only e a paginação pedida', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(queueBody))

    await service.listQueue({ compliantOnly: true, page: 3, pageSize: 50 })

    expect(String(fetcher.mock.calls[0]?.[0])).toBe('/api/approvals/trips?page=3&page_size=50&compliant_only=true')
  })

  it('aprova em lote com POST /approvals/trips/approve e mapeia aprovadas e ignoradas', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse({
      batch_id: 'batch-1',
      approved: [tripDto('trip-1')],
      skipped: [{ trip_id: 'trip-2', code: 'nao_conforme', reason: 'Há despesa com alerta' }],
    }))

    const result = await service.approveBatch(['trip-1', 'trip-2', 'trip-1'])

    expect(String(fetcher.mock.calls[0]?.[0])).toBe('/api/approvals/trips/approve')
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetcher.mock.calls[0]?.[1]).not.toHaveProperty('timeoutMs')
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({ trip_ids: ['trip-1', 'trip-2'] })
    expect(result.batchId).toBe('batch-1')
    expect(result.approved.map((trip) => [trip.id, trip.status])).toEqual([['trip-1', 'aprovada']])
    expect(result.skipped).toEqual([{ tripId: 'trip-2', code: 'nao_conforme', reason: 'Há despesa com alerta' }])
  })

  it('solicita 60 segundos para a aprovação em lote', async () => {
    const request = vi.fn().mockResolvedValue({ batch_id: 'batch-1', approved: [], skipped: [] })
    const service = new HttpApprovalQueueService({ request })

    await service.approveBatch(['trip-1'])

    expect(request).toHaveBeenCalledWith('/approvals/trips/approve', expect.objectContaining({ timeoutMs: 60_000 }))
  })

  it('recusa lote vazio ou com mais de 50 viagens sem chamar a API', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse({}))

    await expect(service.approveBatch([])).rejects.toThrow('ao menos uma viagem')
    await expect(service.approveBatch(Array.from({ length: 51 }, (_, index) => `t${index}`))).rejects.toThrow('no máximo 50')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each([403, 422, 503])('propaga o erro %s do backend', async (status) => {
    const { service } = serviceWith(() => jsonResponse({ detail: 'Trilha de auditoria indisponível' }, status))

    await expect(service.listQueue()).rejects.toMatchObject({ status, message: 'Trilha de auditoria indisponível' })
    await expect(service.approveBatch(['trip-1'])).rejects.toMatchObject({ status, message: 'Trilha de auditoria indisponível' })
  })
})
