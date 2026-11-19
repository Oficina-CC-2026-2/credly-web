import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from '../../auth/services/api-client'
import { HttpTripService } from './trip-service'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serviceWith(responder: () => Response) {
  const fetcher = vi.fn<typeof fetch>(async () => responder())
  return { fetcher, service: new HttpTripService(new ApiClient('/api', fetcher as typeof fetch)) }
}

const urlOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => String(fetcher.mock.calls[call]?.[0])

const tripDto = (overrides: Record<string, unknown> = {}) => ({
  id: 'trip-1', tenant_id: 't1', user_id: 'u1', origin_city: 'Brasília', start_date: '2026-10-20', end_date: '2026-10-24',
  status: 'rejeitada', created_at: '2026-10-20T09:00:00Z',
  rejection_reason: 'Sem comprovante', submitted_at: '2026-10-24T18:00:00Z', decided_at: '2026-10-25T10:00:00Z',
  decided_by: { id: 'g1', name: 'Ana Gestora' },
  ...overrides,
})

describe('HttpTripService', () => {
  it('lista com a janela limit/offset e mapeia os dados da decisão', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse({ items: [tripDto()], page: 3, page_size: 20, total: 45 }))

    const page = await service.listTrips({ page: 3, pageSize: 20 })

    expect(urlOf(fetcher)).toBe('/api/trips?limit=20&offset=40')
    expect(page).toMatchObject({ page: 3, pageSize: 20, total: 45 })
    expect(page.items[0]).toMatchObject({
      id: 'trip-1',
      rejectionReason: 'Sem comprovante',
      submittedAt: '2026-10-24T18:00:00Z',
      decidedAt: '2026-10-25T10:00:00Z',
      decidedBy: { id: 'g1', name: 'Ana Gestora' },
    })
  })

  it('envia os filtros status, from, to e user_id', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse({ items: [], page: 1, page_size: 20, total: 0 }))

    await service.listTrips({ status: 'aprovada', from: '2026-10-01', to: '2026-10-31', userId: 'u1' })

    expect(urlOf(fetcher)).toBe('/api/trips?limit=20&offset=0&status=aprovada&from=2026-10-01&to=2026-10-31&user_id=u1')
  })

  it('reabre a viagem com POST /trips/{id}/reopen e devolve a viagem aberta', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(tripDto({
      status: 'aberta', end_date: null, submitted_at: null, decided_at: null, decided_by: null,
    })))

    const trip = await service.reopenTrip('trip 1')

    expect(urlOf(fetcher)).toBe('/api/trips/trip%201/reopen')
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(trip).toMatchObject({ status: 'aberta', endDate: null, decidedBy: null, rejectionReason: 'Sem comprovante' })
  })

  it.each([
    [403, 'Apenas o dono da viagem pode reabri-la'],
    [404, 'Viagem não encontrada'],
    [409, 'Apenas viagens rejeitadas podem ser reabertas'],
    [503, 'Trilha de auditoria indisponível'],
  ])('propaga o erro %s com o detail do backend', async (status, detail) => {
    const { service } = serviceWith(() => jsonResponse({ detail }, status))

    await expect(service.reopenTrip('trip-1')).rejects.toMatchObject({ status, message: detail })
    await expect(service.listTrips()).rejects.toMatchObject({ status, message: detail })
  })
})
