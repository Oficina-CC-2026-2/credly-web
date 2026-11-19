import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { useAuth } from '../../auth/use-auth'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { formatDateTime } from '../format'
import {
  announceNotificationsChanged,
  notificationService,
  type NotificationService,
} from '../services/notification-service'
import { notificationTripId, type AppNotification, type NotificationPage } from '../types'
import '../notifications.css'

const PAGE_SIZE = 20

type Filter = 'all' | 'unread'

export function NotificationsPage({ service = notificationService }: { service?: NotificationService }) {
  const { user } = useAuth()
  const [filter, setFilter] = useState<Filter>('all')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<NotificationPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set())
  const [markingAll, setMarkingAll] = useState(false)
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true)
    setError('')
    try {
      const result = await service.list({ unreadOnly: filter === 'unread', page, pageSize: PAGE_SIZE })
      if (requestId === requestRef.current) setData(result)
    } catch (reason) {
      if (requestId === requestRef.current) setError(userFacingError(reason))
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [filter, page, service])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void load() }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [load])

  async function markRead(notification: AppNotification) {
    if (notification.read || busyIds.has(notification.id)) return
    setBusyIds((current) => new Set(current).add(notification.id))
    setError(''); setSuccess('')
    try {
      await service.markRead(notification.id)
      announceNotificationsChanged()
      await load()
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setBusyIds((current) => {
        const next = new Set(current)
        next.delete(notification.id)
        return next
      })
    }
  }

  async function markAllRead() {
    setMarkingAll(true)
    setError(''); setSuccess('')
    try {
      const updated = await service.markAllRead()
      setSuccess(updated === 1 ? '1 notificação marcada como lida.' : `${updated} notificações marcadas como lidas.`)
      announceNotificationsChanged()
      await load()
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setMarkingAll(false)
    }
  }

  function changeFilter(next: Filter) {
    setFilter(next)
    setPage(1)
    setSuccess('')
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const unread = data?.unreadCount ?? 0
  // Só o gestor (admin) tem a tela de revisão da viagem; os demais perfis recebem o texto.
  const canOpenTrip = user?.role === 'admin'
  // O colaborador é avisado sobre as próprias viagens; o gestor, sobre as da equipe.
  const description = user?.role === 'colaborador'
    ? 'Acompanhe o envio e a decisão das suas viagens.'
    : 'Acompanhe o envio e a decisão das viagens da sua equipe.'

  return (
    <AppPageLayout
      eyebrow="Avisos"
      title="Notificações"
      description={description}
      actions={(
        <Button type="button" variant="secondary" loading={markingAll} disabled={unread === 0 || loading} onClick={() => void markAllRead()}>
          Marcar todas como lidas
        </Button>
      )}
    >
      <FeedbackMessage tone="success">{success}</FeedbackMessage>
      <FeedbackMessage tone="error">{error}</FeedbackMessage>

      <div className="notification-filters" role="group" aria-label="Filtrar notificações">
        <button type="button" className={`notification-filter${filter === 'all' ? ' notification-filter--active' : ''}`} aria-pressed={filter === 'all'} onClick={() => changeFilter('all')}>
          Todas
        </button>
        <button type="button" className={`notification-filter${filter === 'unread' ? ' notification-filter--active' : ''}`} aria-pressed={filter === 'unread'} onClick={() => changeFilter('unread')}>
          Não lidas{data ? ` (${unread})` : ''}
        </button>
      </div>

      {loading && !data ? (
        <div className="panel-state" aria-busy="true"><p role="status">Carregando notificações…</p></div>
      ) : data && data.items.length === 0 ? (
        <div className="empty-state" role="status">
          <strong>{filter === 'unread' ? 'Nenhuma notificação não lida' : 'Nenhuma notificação por aqui'}</strong>
          <p>Quando uma viagem for enviada ou decidida, o aviso aparece nesta lista.</p>
        </div>
      ) : data ? (
        <ul className="notification-list" aria-busy={loading}>
          {data.items.map((notification) => {
            const tripId = notificationTripId(notification)
            return (
              <li key={notification.id} className={`notification-item${notification.read ? '' : ' notification-item--unread'}`}>
                <div className="notification-item__body">
                  <div className="notification-item__heading">
                    <strong>{notification.title}</strong>
                    {notification.read ? null : <span className="status-badge status-badge--pending">Nova</span>}
                  </div>
                  <p className="notification-item__text">{notification.body}</p>
                  <small>{formatDateTime(notification.createdAt)}</small>
                </div>
                <div className="notification-item__actions">
                  {canOpenTrip && tripId ? (
                    <Link className="text-link" to={`/app/admin/aprovacoes/${encodeURIComponent(tripId)}`} onClick={() => void markRead(notification)}>
                      Abrir viagem
                    </Link>
                  ) : null}
                  {notification.read ? null : (
                    <Button type="button" variant="secondary" loading={busyIds.has(notification.id)} onClick={() => void markRead(notification)}>
                      Marcar como lida
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}

      {data && data.total > data.pageSize ? (
        <nav className="notification-pager" aria-label="Paginação das notificações">
          <Button type="button" variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Anterior</Button>
          <span aria-live="polite">Página {page} de {totalPages}</span>
          <Button type="button" variant="secondary" disabled={page >= totalPages || loading} onClick={() => setPage((current) => current + 1)}>Próxima</Button>
        </nav>
      ) : null}
    </AppPageLayout>
  )
}
