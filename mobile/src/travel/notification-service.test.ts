import { MobileApiClient } from '../auth/api-client'
import { HttpNotificationService, notificationTripId, type AppNotification } from './notification-service'

function api(request: jest.Mock) {
  return { request } as unknown as MobileApiClient
}

const listResponse = {
  items: [{
    id: 'n1', kind: 'viagem_rejeitada', title: 'Viagem rejeitada', body: 'Motivo: falta nota',
    data: { trip_id: 'trip-1', reason: 'falta nota' }, read: false, created_at: '2026-11-17T18:30:00Z',
  }],
  page: 1, page_size: 20, total: 1, unread_count: 2,
}

describe('HttpNotificationService', () => {
  it('lista com paginação, unread_only e mapeia os campos', async () => {
    const request = jest.fn().mockResolvedValue(listResponse)

    const page = await new HttpNotificationService(api(request)).list({ unreadOnly: true, page: 2, pageSize: 5 })

    expect(request).toHaveBeenCalledWith('/notifications?page=2&page_size=5&unread_only=true', { authenticated: true })
    expect(page).toMatchObject({ page: 1, pageSize: 20, total: 1, unreadCount: 2 })
    const [first] = page.items as [AppNotification]
    expect(first).toMatchObject({ id: 'n1', createdAt: '2026-11-17T18:30:00Z', read: false })
    expect(notificationTripId(first)).toBe('trip-1')
  })

  it('rejeita resposta fora do contrato em vez de mostrar lista vazia', async () => {
    const request = jest.fn().mockResolvedValue({ items: 'nada' })

    await expect(new HttpNotificationService(api(request)).list()).rejects.toThrow('formato inválido')
  })

  it('marca uma como lida e todas como lidas', async () => {
    const request = jest.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce({ updated: 3 })
    const service = new HttpNotificationService(api(request))

    await service.markRead('n 1')
    await expect(service.markAllRead()).resolves.toBe(3)

    expect(request).toHaveBeenNthCalledWith(1, '/notifications/n%201/read', { method: 'POST', authenticated: true })
    expect(request).toHaveBeenNthCalledWith(2, '/notifications/read-all', { method: 'POST', authenticated: true })
  })

  it('propaga os erros da API', async () => {
    const request = jest.fn().mockRejectedValue(new Error('Notificações exigem um tenant'))
    const service = new HttpNotificationService(api(request))

    await expect(service.list()).rejects.toThrow('exigem um tenant')
    await expect(service.markRead('n1')).rejects.toThrow('exigem um tenant')
    await expect(service.markAllRead()).rejects.toThrow('exigem um tenant')
  })
})
