import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { isDemoSession } from '../../auth/services/demo-mode'
import { tokenStore } from '../../auth/services/token-store'
import { useAuth } from '../../auth/use-auth'
import {
  NOTIFICATIONS_CHANGED_EVENT,
  notificationService,
  type NotificationService,
} from '../services/notification-service'
import '../notifications.css'

const POLL_MS = 60_000

type NotificationBellProps = {
  service?: NotificationService
  pollMs?: number
}

// Sem push no backend: o sino consulta a contagem de não lidas a cada minuto.
export function NotificationBell({ service = notificationService, pollMs = POLL_MS }: NotificationBellProps) {
  const { user } = useAuth()
  const [unread, setUnread] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)

  // Super admin não tem tenant (a API responde 403) e a sessão de demonstração não tem backend.
  const enabled = Boolean(
    user && user.role !== 'super_admin' && tokenStore.hasSession() && !isDemoSession(),
  )

  const refresh = useCallback(async () => {
    try {
      const page = await service.list({ unreadOnly: true, page: 1, pageSize: 1 })
      setUnread(page.unreadCount)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [service])

  useEffect(() => {
    if (!enabled) return undefined
    const first = globalThis.setTimeout(() => { void refresh() }, 0)
    const timer = globalThis.setInterval(() => { void refresh() }, pollMs)
    const onChanged = () => { void refresh() }
    globalThis.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged)
    return () => {
      globalThis.clearTimeout(first)
      globalThis.clearInterval(timer)
      globalThis.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged)
    }
  }, [enabled, pollMs, refresh])

  if (!enabled) return null

  const count = unread ?? 0
  const label = failed
    ? 'Notificações (não foi possível atualizar a contagem)'
    : count > 0
      ? `Notificações, ${count} ${count === 1 ? 'não lida' : 'não lidas'}`
      : 'Notificações, nenhuma não lida'

  return (
    <Link className="notification-bell" to="/app/notificacoes" aria-label={label}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </svg>
      {count > 0 ? <span className="notification-bell__badge" aria-hidden="true">{count > 99 ? '99+' : count}</span> : null}
      {failed ? <span className="notification-bell__badge notification-bell__badge--warn" aria-hidden="true">!</span> : null}
    </Link>
  )
}
