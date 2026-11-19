// GET /notifications, POST /notifications/read-all, POST /notifications/{id}/read (S5-12).
export type AppNotification = {
  id: string
  kind: string
  title: string
  body: string
  data: Record<string, unknown>
  read: boolean
  createdAt: string
}

export type NotificationDto = {
  id: string
  kind: string
  title: string
  body: string
  data?: Record<string, unknown> | null
  read: boolean
  created_at: string
}

export type NotificationListDto = {
  items: NotificationDto[]
  page: number
  page_size: number
  total: number
  unread_count: number
}

export type NotificationPage = {
  items: AppNotification[]
  page: number
  pageSize: number
  total: number
  unreadCount: number
}

export type NotificationQuery = { unreadOnly?: boolean; page?: number; pageSize?: number }

export function notificationFromDto(dto: NotificationDto): AppNotification {
  return {
    id: dto.id,
    kind: dto.kind,
    title: dto.title,
    body: dto.body,
    data: dto.data ?? {},
    read: dto.read,
    createdAt: dto.created_at,
  }
}

export function notificationPageFromDto(dto: NotificationListDto): NotificationPage {
  return {
    items: dto.items.map(notificationFromDto),
    page: dto.page,
    pageSize: dto.page_size,
    total: dto.total,
    unreadCount: dto.unread_count,
  }
}

// `data.trip_id` permite abrir a viagem; `data.reason` traz o motivo da rejeição.
export function notificationTripId(notification: AppNotification): string | null {
  const tripId = notification.data.trip_id
  return typeof tripId === 'string' && tripId ? tripId : null
}
