import { ApiClient } from '../../auth/services/api-client'
import {
  notificationPageFromDto,
  type NotificationListDto,
  type NotificationPage,
  type NotificationQuery,
} from '../types'

export interface NotificationService {
  list(query?: NotificationQuery): Promise<NotificationPage>
  markRead(notificationId: string): Promise<void>
  markAllRead(): Promise<number>
}

type NotificationApi = Pick<ApiClient, 'request'>

// Sem fallback de demonstração: qualquer erro da API chega à tela.
export class HttpNotificationService implements NotificationService {
  constructor(private readonly api: NotificationApi = new ApiClient()) {}

  async list({ unreadOnly = false, page = 1, pageSize = 20 }: NotificationQuery = {}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
    if (unreadOnly) params.set('unread_only', 'true')
    const dto = await this.api.request<NotificationListDto>(`/notifications?${params}`, { authenticated: true })
    return notificationPageFromDto(dto)
  }

  async markRead(notificationId: string) {
    await this.api.request<void>(`/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'POST',
      authenticated: true,
    })
  }

  async markAllRead() {
    const result = await this.api.request<{ updated: number }>('/notifications/read-all', {
      method: 'POST',
      authenticated: true,
    })
    return result.updated
  }
}

export const notificationService: NotificationService = new HttpNotificationService()

// Avisa o sino do cabeçalho quando a lista muda (marcar como lida) sem esperar o próximo ciclo.
export const NOTIFICATIONS_CHANGED_EVENT = 'credly:notifications-changed'

export function announceNotificationsChanged() {
  globalThis.dispatchEvent?.(new Event(NOTIFICATIONS_CHANGED_EVENT))
}
