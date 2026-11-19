import { MobileApiClient, mobileApiClient } from '../auth/api-client'

/** GET /notifications, POST /notifications/read-all e POST /notifications/{id}/read (S5-12). */
export type AppNotification = {
  id: string
  kind: string
  title: string
  body: string
  data: Record<string, unknown>
  read: boolean
  createdAt: string
}

export type NotificationPage = {
  items: AppNotification[]
  page: number
  pageSize: number
  total: number
  unreadCount: number
}

export type NotificationQuery = { unreadOnly?: boolean; page?: number; pageSize?: number }

type NotificationResponse = {
  id: string
  kind: string
  title: string
  body: string
  data?: Record<string, unknown> | null
  read: boolean
  created_at: string
}

type NotificationListResponse = {
  items: NotificationResponse[]
  page: number
  page_size: number
  total: number
  unread_count: number
}

export interface NotificationService {
  list(query?: NotificationQuery): Promise<NotificationPage>
  markRead(notificationId: string): Promise<void>
  markAllRead(): Promise<number>
}

/** `data.trip_id` abre a viagem; `data.reason` traz o motivo da rejeição. */
export function notificationTripId(notification: AppNotification): string | null {
  const tripId = notification.data.trip_id
  return typeof tripId === 'string' && tripId ? tripId : null
}

export class HttpNotificationService implements NotificationService {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}

  async list({ unreadOnly = false, page = 1, pageSize = 20 }: NotificationQuery = {}): Promise<NotificationPage> {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
    if (unreadOnly) params.set('unread_only', 'true')
    const response = await this.api.request<NotificationListResponse>(`/notifications?${params}`, { authenticated: true })
    if (!response || !Array.isArray(response.items) || !Number.isFinite(response.unread_count)) {
      throw new Error('A API retornou as notificações em formato inválido.')
    }
    return {
      items: response.items.map((item) => ({
        id: item.id,
        kind: item.kind,
        title: item.title,
        body: item.body,
        data: item.data ?? {},
        read: item.read,
        createdAt: item.created_at,
      })),
      page: response.page,
      pageSize: response.page_size,
      total: response.total,
      unreadCount: response.unread_count,
    }
  }

  async markRead(notificationId: string): Promise<void> {
    await this.api.request<void>(`/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'POST',
      authenticated: true,
    })
  }

  async markAllRead(): Promise<number> {
    const response = await this.api.request<{ updated: number }>('/notifications/read-all', {
      method: 'POST',
      authenticated: true,
    })
    return response.updated
  }
}

export const notificationService = new HttpNotificationService()
