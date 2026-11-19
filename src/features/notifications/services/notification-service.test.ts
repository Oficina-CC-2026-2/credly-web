import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from '../../auth/services/api-client'
import { HttpNotificationService } from './notification-service'
import { notificationTripId } from '../types'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serviceWith(responder: () => Response) {
  const fetcher = vi.fn<typeof fetch>(async () => responder())
  return { fetcher, service: new HttpNotificationService(new ApiClient('/api', fetcher as typeof fetch)) }
}

const listBody = {
  items: [{
    id: 'n1', kind: 'viagem_rejeitada', title: 'Viagem rejeitada', body: 'Motivo: falta comprovante',
    data: { trip_id: 'trip-1', reason: 'falta comprovante' }, read: false, created_at: '2026-11-17T18:30:00Z',
  }],
  page: 1, page_size: 20, total: 1, unread_count: 3,
}

describe('HttpNotificationService', () => {
  it('lista as notificações com paginação e mapeia os campos', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(listBody))

    const page = await service.list({ page: 2, pageSize: 10 })

    expect(String(fetcher.mock.calls[0]?.[0])).toBe('/api/notifications?page=2&page_size=10')
    expect(page).toMatchObject({ page: 1, pageSize: 20, total: 1, unreadCount: 3 })
    expect(page.items[0]).toMatchObject({ id: 'n1', createdAt: '2026-11-17T18:30:00Z', read: false })
    expect(notificationTripId(page.items[0])).toBe('trip-1')
  })

  it('filtra as não lidas com unread_only', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(listBody))

    await service.list({ unreadOnly: true, page: 1, pageSize: 1 })

    expect(String(fetcher.mock.calls[0]?.[0])).toBe('/api/notifications?page=1&page_size=1&unread_only=true')
  })

  it('marca uma notificação como lida com POST /notifications/{id}/read', async () => {
    const { fetcher, service } = serviceWith(() => new Response(null, { status: 204 }))

    await expect(service.markRead('n 1')).resolves.toBeUndefined()

    expect(String(fetcher.mock.calls[0]?.[0])).toBe('/api/notifications/n%201/read')
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe('POST')
  })

  it('marca todas como lidas e devolve a quantidade atualizada', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse({ updated: 4 }))

    await expect(service.markAllRead()).resolves.toBe(4)

    expect(String(fetcher.mock.calls[0]?.[0])).toBe('/api/notifications/read-all')
  })

  it.each([403, 404, 503])('propaga o erro %s sem dados de demonstração', async (status) => {
    const { service } = serviceWith(() => jsonResponse({ detail: 'falha' }, status))

    await expect(service.list()).rejects.toMatchObject({ status })
    await expect(service.markRead('n1')).rejects.toMatchObject({ status })
    await expect(service.markAllRead()).rejects.toMatchObject({ status })
  })

  it('devolve data vazio quando a API omite o campo e não oferece trip_id', async () => {
    const { service } = serviceWith(() => jsonResponse({
      ...listBody, items: [{ ...listBody.items[0], data: null }],
    }))

    const page = await service.list()

    expect(page.items[0].data).toEqual({})
    expect(notificationTripId(page.items[0])).toBeNull()
  })
})
