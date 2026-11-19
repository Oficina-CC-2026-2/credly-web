import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'
import { theme } from '../theme'
import { shortInstant } from './format'
import { notificationTripId, type AppNotification, type NotificationPage, type NotificationService } from './notification-service'
import type { TripService, TripSummary } from './trip-service'
import { Button, Page, message, styles } from './ui'

/** Avisos do colaborador: viagem aprovada ou rejeitada (com o motivo) e decisões por despesa. */
export function NotificationsScreen({ notifications, trips, onBack, onOpenTrip }: {
  notifications: NotificationService
  trips: TripService
  onBack(): void
  onOpenTrip(trip: TripSummary): void
}) {
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<NotificationPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setData(await notifications.list({ unreadOnly, page, pageSize: 20 }))
    } catch (reason) {
      setError(message(reason))
    } finally {
      setLoading(false)
    }
  }, [notifications, page, unreadOnly])

  useEffect(() => {
    let active = true
    notifications.list({ unreadOnly, page, pageSize: 20 })
      .then((result) => { if (active) { setData(result); setError('') } })
      .catch((reason: unknown) => { if (active) setError(message(reason)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [notifications, page, unreadOnly])

  async function markRead(notification: AppNotification) {
    if (notification.read || busyId) return
    setBusyId(notification.id)
    setFeedback('')
    try {
      await notifications.markRead(notification.id)
      await load()
    } catch (reason) {
      setError(message(reason))
    } finally {
      setBusyId(null)
    }
  }

  async function markAllRead() {
    setBusyId('all')
    setFeedback('')
    try {
      const updated = await notifications.markAllRead()
      setFeedback(updated === 1 ? '1 aviso marcado como lido.' : `${updated} avisos marcados como lidos.`)
      await load()
    } catch (reason) {
      setError(message(reason))
    } finally {
      setBusyId(null)
    }
  }

  async function openTrip(notification: AppNotification, tripId: string) {
    setBusyId(notification.id)
    setError('')
    try {
      const detail = await trips.get(tripId)
      if (!notification.read) await notifications.markRead(notification.id).catch(() => undefined)
      onOpenTrip(detail)
    } catch (reason) {
      setError(message(reason))
    } finally {
      setBusyId(null)
    }
  }

  const unread = data?.unreadCount ?? 0
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  return (
    <Page title="Avisos" subtitle={data ? `${unread} ${unread === 1 ? 'aviso não lido' : 'avisos não lidos'}` : 'Decisões sobre as suas viagens'} onBack={onBack}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button label="Todos" onPress={() => { setUnreadOnly(false); setPage(1); setLoading(true) }} secondary={unreadOnly} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Não lidos" onPress={() => { setUnreadOnly(true); setPage(1); setLoading(true) }} secondary={!unreadOnly} />
        </View>
      </View>
      <Button label="Marcar todos como lidos" onPress={() => void markAllRead()} disabled={unread === 0 || busyId !== null} secondary />
      {loading ? <ActivityIndicator accessibilityLabel="Carregando avisos" color={theme.colors.primary} /> : null}
      {feedback ? <Text accessibilityLiveRegion="polite" style={styles.success}>{feedback}</Text> : null}
      {error ? (
        <View style={styles.notice}>
          <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
          <Button label="Tentar carregar novamente" onPress={() => void load()} secondary />
        </View>
      ) : null}
      {!loading && !error && data && data.items.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{unreadOnly ? 'Nenhum aviso não lido' : 'Nenhum aviso por aqui'}</Text>
          <Text style={styles.body}>Quando uma viagem sua for aprovada ou rejeitada, o aviso aparece aqui com o motivo.</Text>
        </View>
      ) : null}
      {data?.items.map((notification) => {
        const tripId = notificationTripId(notification)
        return (
          <View key={notification.id} style={[styles.card, !notification.read && { borderColor: theme.colors.primary }]}>
            <View style={styles.row}>
              <Text style={[styles.cardTitle, { flex: 1 }]}>{notification.title}</Text>
              {notification.read ? null : <Text style={[styles.label, { color: theme.colors.primary }]}>Novo</Text>}
            </View>
            <Text style={styles.body}>{notification.body}</Text>
            <Text style={[styles.body, { fontSize: 12 }]}>{shortInstant(notification.createdAt)}</Text>
            {tripId ? <Button label="Ver viagem" onPress={() => void openTrip(notification, tripId)} disabled={busyId !== null} /> : null}
            {notification.read ? null : <Button label="Marcar como lido" onPress={() => void markRead(notification)} disabled={busyId !== null} secondary />}
          </View>
        )
      })}
      {data && data.total > data.pageSize ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.body}>Página {page} de {totalPages}</Text>
          <Button label="Página anterior" onPress={() => { setPage((current) => current - 1); setLoading(true) }} disabled={page <= 1 || loading} secondary />
          <Button label="Próxima página" onPress={() => { setPage((current) => current + 1); setLoading(true) }} disabled={page >= totalPages || loading} secondary />
        </View>
      ) : null}
    </Page>
  )
}
