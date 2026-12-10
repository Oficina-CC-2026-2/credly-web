import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native'
import type { AuthUser } from '../auth/types'
import { isApiError, isApiUnavailableError, isDuplicateReceiptError, isInvalidReceiptError } from '../auth/errors'
import { offlineQueue } from '../offline/offline-queue'
import { offlineReferenceCache, type OfflineReferenceCache } from '../offline/reference-cache'
import { isLocalTripId, type OfflineQueue, type PendingTrip, type QueueOwner } from '../offline/types'
import { theme } from '../theme'
import { Button, Page, message, styles } from './ui'
import { DateField } from './DateField'
import { decimalFromDigits, formatBrlDigits, localToday, validIsoDate } from './expense-validation'
import { expenseService, newIdempotencyKey, type ExpenseCategory, type ExpenseResult, type ExpenseService } from './expense-service'
import { NotificationsScreen } from './NotificationsScreen'
import { notificationService, type NotificationService } from './notification-service'
import { ocrService, type OcrService } from './ocr-service'
import {
  DEFAULT_OCR_POLL_INTERVAL_MS,
  DEFAULT_OCR_POLL_MAX_ATTEMPTS,
  OcrReviewScreen,
  ReceiptStatusBadge,
  useOcrStatusPolling,
} from './OcrReview'
import { receiptMedia, type PreparedReceipt, type ReceiptMedia } from './receipt-media'
import { receiptUploader, type ReceiptUploader } from './receipt-service'
import { isProcessing, receiptStatus, RECEIPT_STATUS_COPY } from './receipt-status'
import { tripService, type TripDetail, type TripExpenseItem, type TripService, type TripSummary } from './trip-service'
import { closeSuccessText, lockedTripNotice, tripStatusLabel } from './trip-status'
import { ReceiptPreview } from './ReceiptPreview'
import { PendingSyncCard, usePendingOperations, useQueueDrained } from './PendingSync'
import { money, shortDate, shortInstant } from './format'

/** Fila persistente de viagens e despesas criadas sem rede, mais o cache de viagens e categorias. */
export type OfflineServices = {
  queue: OfflineQueue
  references: OfflineReferenceCache
}

export type TravelServices = {
  trips: TripService
  expenses: ExpenseService
  media: ReceiptMedia
  receipts: ReceiptUploader
  ocr: OcrService
  /** Avisos de aprovação e rejeição; sem ele a tela de avisos não é oferecida. */
  notifications?: NotificationService
  /** Modo offline; sem ele o app exige rede em todas as telas. */
  offline?: OfflineServices
}

export type OcrPolling = { intervalMs: number; maxAttempts: number }

const defaultServices: TravelServices = {
  trips: tripService,
  expenses: expenseService,
  media: receiptMedia,
  receipts: receiptUploader,
  ocr: ocrService,
  notifications: notificationService,
  offline: { queue: offlineQueue, references: offlineReferenceCache },
}

const defaultPolling: OcrPolling = {
  intervalMs: DEFAULT_OCR_POLL_INTERVAL_MS,
  maxAttempts: DEFAULT_OCR_POLL_MAX_ATTEMPTS,
}

type Route =
  | { name: 'trips' }
  | { name: 'new-trip' }
  | { name: 'trip-detail'; trip: TripSummary }
  | { name: 'receipt'; trip: TripSummary }
  | { name: 'expense'; trip: TripSummary; objectKey?: string; receipt?: PreparedReceipt }
  | { name: 'edit-expense'; trip: TripSummary; expense: TripExpenseItem }
  | { name: 'result'; trip: TripSummary; result: ExpenseResult; edited?: boolean }
  | { name: 'ocr-review'; trip: TripSummary; expenseId: string }
  | { name: 'notifications' }
  | { name: 'queued'; title: string; text: string }

function TripTotal({ trip, service }: { trip: TripSummary; service: TripService }) {
  const [total, setTotal] = useState<string | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    service.get(trip.id).then((detail) => { if (active) setTotal(detail.total) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [trip.id, service])
  return <Text style={styles.cardTitle}>{error ? 'Total indisponível — abra os detalhes' : total === null ? 'Carregando total…' : `Total parcial: ${money(total)}`}</Text>
}

/** Viagem criada sem rede, ainda só no aparelho, no formato que as telas de despesa esperam. */
function localTrip(trip: PendingTrip): TripSummary {
  return { id: trip.localId, origin_city: trip.originCity, start_date: trip.startDate, status: 'aberta' }
}

/** Lista as viagens do servidor e guarda uma cópia; sem rede, devolve a última cópia salva. */
async function loadTrips(services: Pick<TravelServices, 'trips' | 'offline'>, owner: QueueOwner) {
  try {
    const trips = await services.trips.list()
    await services.offline?.references.saveTrips(owner, trips).catch(() => undefined)
    return { trips, fromCache: false }
  } catch (reason) {
    if (services.offline && isApiUnavailableError(reason)) {
      const cached = await services.offline.references.trips(owner).catch(() => [])
      if (cached.length > 0) return { trips: cached, fromCache: true }
    }
    throw reason
  }
}

/** Lista as categorias do servidor e guarda uma cópia; sem rede, devolve a última cópia salva. */
async function loadCategories(services: Pick<TravelServices, 'expenses' | 'offline'>, owner: QueueOwner) {
  try {
    const categories = await services.expenses.listCategories()
    await services.offline?.references.saveCategories(owner, categories).catch(() => undefined)
    return { categories, fromCache: false }
  } catch (reason) {
    if (services.offline && isApiUnavailableError(reason)) {
      const cached = await services.offline.references.categories(owner).catch(() => [])
      if (cached.length > 0) return { categories: cached, fromCache: true }
    }
    throw reason
  }
}

function TripsScreen({ user, owner, services, onSelect, onOpenDetail, onNewTrip, onOpenNotifications, onLogout }: {
  user: AuthUser
  owner: QueueOwner
  services: TravelServices
  onSelect(trip: TripSummary): void
  onOpenDetail(trip: TripSummary): void
  onNewTrip(): void
  onOpenNotifications(): void
  onLogout(): Promise<void>
}) {
  const [trips, setTrips] = useState<TripSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [visibleCount, setVisibleCount] = useState(10)
  const [unreadNotices, setUnreadNotices] = useState<number | null>(null)
  const [fromCache, setFromCache] = useState(false)
  const notifications = services.notifications
  const pending = usePendingOperations(services.offline?.queue, owner)
  const pendingTrips = pending.filter((item): item is PendingTrip => item.kind === 'trip')

  // Contagem de avisos não lidos no botão; se falhar, o botão continua sem número.
  useEffect(() => {
    if (!notifications) return undefined
    let active = true
    notifications.list({ unreadOnly: true, page: 1, pageSize: 1 })
      .then((result) => { if (active) setUnreadNotices(result.unreadCount) })
      .catch(() => { /* sem contagem */ })
    return () => { active = false }
  }, [notifications])

  // Só o que `loadTrips` lê: o objeto `services` inteiro muda de identidade sem que isso importe.
  const tripService = services.trips
  const offline = services.offline

  // Só a resposta da carga mais recente vale: sem isso, uma carga antiga que termina depois
  // (a da abertura da tela, lenta) sobrescreveria a lista recarregada quando a fila esvaziou.
  const loadSeq = useRef(0)
  const load = useCallback(() => {
    const seq = ++loadSeq.current
    return loadTrips({ trips: tripService, offline }, owner)
      .then((result) => {
        if (seq !== loadSeq.current) return
        setTrips(result.trips)
        setFromCache(result.fromCache)
      })
      .catch((reason: unknown) => { if (seq === loadSeq.current) setError(message(reason)) })
      .finally(() => { if (seq === loadSeq.current) setLoading(false) })
  }, [tripService, offline, owner])
  const reload = useCallback(() => {
    setLoading(true)
    setError('')
    return load()
  }, [load])

  useEffect(() => {
    void load()
    // Ao sair da tela (ou trocar de serviço/pessoa) a carga em andamento deixa de valer.
    return () => { loadSeq.current += 1 }
  }, [load])

  // Quando itens da fila saem (enviados ao servidor), a lista ganha as viagens novas.
  useQueueDrained(pending, reload)

  return (
    <Page title="Minhas viagens" subtitle={`Olá, ${user.name}. Selecione uma viagem ou abra uma nova.`}>
      <Button label="Nova viagem" onPress={onNewTrip} />
      {notifications ? (
        <Button
          label={unreadNotices ? `Avisos (${unreadNotices} ${unreadNotices === 1 ? 'novo' : 'novos'})` : 'Avisos'}
          onPress={onOpenNotifications}
          secondary
        />
      ) : null}
      {loading ? <ActivityIndicator accessibilityLabel="Carregando viagens" color={theme.colors.primary} /> : null}
      {services.offline ? <PendingSyncCard items={pending} queue={services.offline.queue} owner={owner} /> : null}
      {fromCache && !error ? (
        <View style={styles.notice}>
          <Text accessibilityLiveRegion="polite" style={styles.warning}>Sem conexão: estas são as viagens salvas neste aparelho na última vez em que o app esteve online.</Text>
          <Button label="Atualizar" onPress={() => void reload()} disabled={loading} secondary />
        </View>
      ) : null}
      {error ? (
        <View style={styles.notice}>
          <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
          {services.offline ? <Text style={styles.body}>Você pode abrir uma nova viagem agora; ela é enviada quando a conexão voltar.</Text> : null}
          <Button label="Tentar carregar novamente" onPress={() => void reload()} secondary />
        </View>
      ) : null}
      {pendingTrips.map((trip) => (
        <View key={trip.localId} style={styles.card}>
          <Text style={styles.cardTitle}>{trip.originCity}</Text>
          <Text style={styles.body}>Início: {shortDate(trip.startDate)} • Aguardando envio</Text>
          <Text style={styles.warning}>Esta viagem está só neste aparelho e será enviada quando houver conexão.</Text>
          {trip.status === 'pending' ? (
            <Button label={`Registrar despesa em ${trip.originCity}`} onPress={() => onSelect(localTrip(trip))} />
          ) : null}
        </View>
      ))}
      {!loading && !error && trips.length === 0 && pendingTrips.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Nenhuma viagem aberta</Text>
          <Text style={styles.body}>Abra uma nova viagem para começar a registrar despesas da sua deslocação.</Text>
          <Button label="Abrir minha primeira viagem" onPress={onNewTrip} />
        </View>
      ) : null}
      {[...trips].sort((a, b) => Number(b.status === 'aberta') - Number(a.status === 'aberta') || b.start_date.localeCompare(a.start_date)).slice(0, visibleCount).map((trip) => (
        <View key={trip.id} style={styles.card}>
          <Text style={styles.cardTitle}>{trip.origin_city}</Text>
          <Text style={styles.body}>Início: {shortDate(trip.start_date)}{trip.end_date ? ` · Fim: ${shortDate(trip.end_date)}` : ''} • {tripStatusLabel(trip.status)}</Text>
          {trip.status === 'rejeitada' && trip.rejection_reason ? (
            <Text style={styles.error}>Motivo da rejeição: {trip.rejection_reason}</Text>
          ) : null}
          {fromCache ? <Text style={styles.body}>Total disponível quando houver conexão.</Text> : <TripTotal trip={trip} service={services.trips} />}
          <View style={{ gap: 8 }}>
            <Button label="Ver detalhes e despesas" onPress={() => onOpenDetail(trip)} secondary />
            {trip.status === 'aberta' ? (
              <Button label={`Registrar despesa em ${trip.origin_city}`} onPress={() => onSelect(trip)} />
            ) : null}
          </View>
        </View>
      ))}
      {visibleCount < trips.length ? <Button label="Carregar mais viagens" onPress={() => setVisibleCount((value) => value + 10)} secondary /> : null}
      <Button label="Sair com segurança" onPress={() => void onLogout()} secondary />
    </Page>
  )
}

function NewTripScreen({ services, owner, onBack, onSaved, onQueued }: {
  services: TravelServices
  owner: QueueOwner
  onBack(): void
  onSaved(trip: TripSummary): void
  onQueued(): void
}) {
  const [originCity, setOriginCity] = useState('')
  const [startDate, setStartDate] = useState(localToday())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lastAttempt = useRef<{ signature: string; key: string } | null>(null)

  async function handleSave() {
    if (!originCity.trim()) {
      setError('Informe a cidade de origem.')
      return
    }
    if (!validIsoDate(startDate)) {
      setError('Selecione uma data de início válida.')
      return
    }
    setBusy(true)
    setError('')
    // Mesma chave na tentativa online e na fila: se o pedido chegou ao servidor e a resposta se
    // perdeu, o reenvio repete a viagem em vez de criar outra (assim que o servidor aceitar a chave).
    const signature = `${originCity.trim()}|${startDate}`
    if (lastAttempt.current?.signature !== signature) lastAttempt.current = { signature, key: newIdempotencyKey() }
    const idempotencyKey = lastAttempt.current.key
    try {
      const created = await services.trips.create({
        origin_city: originCity.trim(),
        start_date: startDate,
        idempotencyKey,
      })
      onSaved(created)
    } catch (reason) {
      // Só a falta de conexão vai para a fila; recusa do servidor (validação, permissão) aparece aqui.
      if (services.offline && isApiUnavailableError(reason)) {
        try {
          await services.offline.queue.enqueueTrip(owner, { originCity: originCity.trim(), startDate, idempotencyKey })
          onQueued()
        } catch {
          setError('Sem conexão e não foi possível guardar a viagem neste aparelho. Libere espaço e tente novamente.')
        }
      } else {
        setError(message(reason))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page title="Nova viagem" subtitle="Informe a cidade de origem e a data de início" onBack={onBack}>
      <View style={styles.card}>
        <Text style={styles.label}>Cidade de origem</Text>
        <TextInput
          accessibilityLabel="Cidade de origem"
          placeholder="Ex.: Curitiba"
          placeholderTextColor="#9ca3af"
          value={originCity}
          onChangeText={(v) => { setOriginCity(v); setError('') }}
          style={styles.input}
          editable={!busy}
        />
        <Text style={styles.label}>Data de início</Text>
        <DateField label="Data de início" value={startDate} onChange={(value) => { setStartDate(value); setError('') }} disabled={busy} />
        {error ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
        <Button label={busy ? 'Abrindo viagem...' : 'Abrir viagem'} onPress={() => void handleSave()} disabled={busy} />
      </View>
    </Page>
  )
}

function ExpenseReceiptStatus({ status, editable, onReview }: {
  status: ReturnType<typeof receiptStatus>
  editable: boolean
  onReview(): void
}) {
  if (status === 'sem-nota') return null
  return (
    <View style={{ gap: 6 }}>
      <ReceiptStatusBadge status={status} />
      {status === 'revisar' ? (
        <>
          <Text style={[styles.body, { fontSize: 12 }]}>{RECEIPT_STATUS_COPY.revisar.description}</Text>
          {editable ? <Button label="Conferir dados da nota" onPress={onReview} /> : null}
        </>
      ) : null}
      {status === 'revisao-aprovador' ? (
        <Text style={[styles.body, { fontSize: 12 }]}>{RECEIPT_STATUS_COPY['revisao-aprovador'].description}</Text>
      ) : null}
    </View>
  )
}

function TripDetailScreen({ trip, owner, services, polling, onBack, onAddExpense, onEditExpense, onReview }: {
  trip: TripSummary
  owner: QueueOwner
  services: TravelServices
  polling: OcrPolling
  onBack(): void
  onAddExpense(trip: TripSummary): void
  onEditExpense?(expense: TripExpenseItem): void
  onReview?(expenseId: string): void
}) {
  const [detail, setDetail] = useState<TripDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [confirmingClose, setConfirmingClose] = useState(false)
  const [closing, setClosing] = useState(false)
  const [closeSuccess, setCloseSuccess] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [reopening, setReopening] = useState(false)
  const [reopened, setReopened] = useState(false)
  const pending = usePendingOperations(services.offline?.queue, owner)

  const tripId = trip.id
  const tripService = services.trips

  // Só a resposta da carga mais recente vale (ver `reload` da lista de viagens).
  const detailSeq = useRef(0)
  const fetchDetail = useCallback(() => {
    const seq = ++detailSeq.current
    return tripService.get(tripId)
      .then((loaded) => { if (seq === detailSeq.current) setDetail(loaded) })
      .catch((reason: unknown) => { if (seq === detailSeq.current) setError(message(reason)) })
      .finally(() => { if (seq === detailSeq.current) setLoading(false) })
  }, [tripId, tripService])
  const loadDetail = useCallback(() => {
    setLoading(true)
    setError('')
    return fetchDetail()
  }, [fetchDetail])

  useEffect(() => {
    void fetchDetail()
    return () => { detailSeq.current += 1 }
  }, [fetchDetail])

  // Despesa da fila que chegou ao servidor: recarrega para ela aparecer na lista da viagem.
  const pendingHere = useMemo(
    () => pending.filter((item) => item.kind === 'expense' && item.tripId === tripId),
    [pending, tripId],
  )
  useQueueDrained(pendingHere, loadDetail)

  // Enquanto alguma nota estiver em leitura, recarrega a viagem para refletir o novo status (S5-05).
  const refreshAttempts = useRef(0)
  const hasProcessing = Boolean(detail?.expenses.some((expense) =>
    isProcessing(receiptStatus({ status: expense.status, ocrStatus: expense.ocr_status }))))
  useEffect(() => {
    if (!hasProcessing || refreshAttempts.current >= polling.maxAttempts) return
    let active = true
    const timer = setTimeout(() => {
      refreshAttempts.current += 1
      services.trips.get(trip.id)
        .then((d) => { if (active) setDetail(d) })
        .catch(() => { /* mantém a última leitura; o botão de atualizar continua disponível */ })
    }, polling.intervalMs)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [detail, hasProcessing, polling, services.trips, trip.id])

  async function handleClose() {
    if (closing || deleting) return
    setClosing(true)
    setError('')
    try {
      const closed = await services.trips.close(trip.id)
      // O retorno do encerramento é a fonte do resumo final, mesmo se a próxima leitura falhar.
      setDetail((current) => current ? { ...current, status: closed.status, end_date: closed.end_date, total: closed.summary.total, totals_by_category: closed.summary.totals_by_category } : current)
      setCloseSuccess(true)
      setConfirmingClose(false)
    } catch (reason) {
      setError(message(reason))
    } finally {
      setClosing(false)
    }
  }

  const currentStatus = detail?.status ?? trip.status
  const isClosed = currentStatus !== 'aberta' || closeSuccess

  // POST /trips/{id}/reopen: devolve a viagem rejeitada para `aberta` (as despesas voltam a `registrada`).
  async function handleReopen() {
    if (reopening || closing || deleting) return
    setReopening(true)
    setError('')
    try {
      await services.trips.reopen(trip.id)
      setCloseSuccess(false)
      setReopened(true)
      await loadDetail()
    } catch (reason) {
      setError(message(reason))
    } finally {
      setReopening(false)
    }
  }

  async function removeExpense() {
    if (!deleteId || deleting || closing || isClosed) return
    setDeleting(true)
    setError('')
    try {
      await services.expenses.remove(deleteId)
      setDeleteId(null)
      setDetail(null)
      await loadDetail()
    } catch (reason) { setError(message(reason)) }
    finally { setDeleting(false) }
  }

  return (
    <Page title={trip.origin_city} subtitle={`Início: ${shortDate(trip.start_date)} • ${tripStatusLabel(isClosed && currentStatus === 'aberta' ? 'encerrada' : currentStatus)}`} onBack={onBack}>
      {loading ? <ActivityIndicator accessibilityLabel="Carregando detalhes" color={theme.colors.primary} /> : null}
      {error ? (
        <View style={styles.notice}>
          <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
          <Button label="Tentar carregar novamente" onPress={() => void loadDetail()} secondary />
        </View>
      ) : null}

      {services.offline ? <PendingSyncCard items={pending} queue={services.offline.queue} owner={owner} tripId={trip.id} /> : null}

      {closeSuccess ? (
        <View style={styles.notice}>
          <Text style={styles.success}>{closeSuccessText(currentStatus)}</Text>
        </View>
      ) : null}

      {reopened && currentStatus === 'aberta' ? (
        <View style={styles.notice}>
          <Text style={styles.success}>Viagem reaberta. Corrija as despesas e envie de novo para aprovação.</Text>
        </View>
      ) : null}

      {detail && currentStatus === 'rejeitada' ? (
        <View accessibilityRole="alert" style={[styles.card, { borderColor: theme.colors.error }]}>
          <Text style={[styles.cardTitle, { color: theme.colors.error }]}>Viagem rejeitada</Text>
          <Text style={styles.body}>Motivo: {detail.rejection_reason ?? 'não informado'}</Text>
          {detail.decided_by || detail.decided_at ? (
            <Text style={[styles.body, { fontSize: 12 }]}>
              {detail.decided_by ? `Por ${detail.decided_by.name}` : 'Decisão registrada'}{detail.decided_at ? ` em ${shortInstant(detail.decided_at)}` : ''}.
            </Text>
          ) : null}
          <Button label={reopening ? 'Reabrindo...' : 'Reabrir viagem'} onPress={() => void handleReopen()} disabled={reopening} />
        </View>
      ) : null}

      {detail && currentStatus === 'aberta' && !closeSuccess && detail.rejection_reason ? (
        <View style={styles.notice}>
          <Text style={styles.warning}>Motivo da rejeição anterior: {detail.rejection_reason}</Text>
        </View>
      ) : null}

      {detail && currentStatus === 'aprovada' ? (
        <View style={styles.notice}>
          <Text style={styles.success}>
            Viagem aprovada{detail.decided_by ? ` por ${detail.decided_by.name}` : ''}{detail.decided_at ? ` em ${shortInstant(detail.decided_at)}` : ''}.
          </Text>
        </View>
      ) : null}

      {detail ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Resumo financeiro</Text>
            <Text style={[styles.body, { fontSize: 18, fontWeight: '700', color: theme.colors.ink }]}>
              Total da viagem: {money(detail.total)}
            </Text>
            <Text style={styles.label}>Totais por categoria:</Text>
            {detail.totals_by_category.length === 0 ? (
              <Text style={styles.body}>Nenhuma despesa lançada nesta viagem.</Text>
            ) : (
              detail.totals_by_category.map((cat) => (
                <View key={cat.category_id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={styles.body}>{cat.category_name} ({cat.expense_count}):</Text>
                  <Text style={[styles.body, { fontWeight: '600' }]}>{money(cat.total)}</Text>
                </View>
              ))
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Despesas ({detail.expenses.length})</Text>
            {hasProcessing ? (
              <Button label="Atualizar status das notas" onPress={() => void loadDetail()} disabled={loading} secondary />
            ) : null}
            {detail.expenses.length === 0 ? (
              <Text style={styles.body}>Nenhuma despesa cadastrada ainda.</Text>
            ) : (
              detail.expenses.map((exp) => (
                <View key={exp.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#dfe3f8', gap: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontWeight: '700', fontSize: 15, color: theme.colors.ink }}>{money(exp.amount)}</Text>
                    <Text style={{ fontSize: 13, color: '#6b7280' }}>{shortDate(exp.expense_date)}</Text>
                  </View>
                  <Text style={styles.label}>{detail.totals_by_category.find((category) => category.category_id === exp.category_id)?.category_name ?? 'Despesa'}</Text>
                  {exp.receipt ? <ReceiptPreview objectKey={exp.receipt.object_key} receipts={services.receipts} /> : <Text style={styles.body}>Sem comprovante anexado</Text>}
                  {exp.policy_status ? (
                    <Text style={[styles.label, styles[exp.policy_status]]}>
                      {exp.policy_status === 'conforme' ? '✓ Conforme' : exp.policy_status === 'alerta' ? '⚠ Alerta' : '✕ Violação'}
                    </Text>
                  ) : null}
                  {exp.policy_reasons?.map((r, i) => (
                    <Text key={i} style={[styles.body, { fontSize: 12 }]}>• {r}</Text>
                  ))}
                  <ExpenseReceiptStatus
                    status={receiptStatus({ status: exp.status, ocrStatus: exp.ocr_status })}
                    editable={!isClosed}
                    onReview={() => onReview?.(exp.id)}
                  />
                  {!isClosed ? (
                    <View style={{ gap: 8, marginTop: 8 }}>
                      {onEditExpense ? (
                        <Button label={`Editar despesa de ${money(exp.amount)}`} onPress={() => onEditExpense(exp)} disabled={closing || deleting} secondary />
                      ) : null}
                      {deleteId === exp.id ? (
                        <View style={styles.notice}>
                          <Text style={styles.warning}>Excluir esta despesa de {money(exp.amount)} e o comprovante? Esta ação não pode ser desfeita.</Text>
                          <Button label="Confirmar exclusão" onPress={() => void removeExpense()} disabled={deleting} />
                          <Button label="Cancelar exclusão" onPress={() => setDeleteId(null)} disabled={deleting} secondary />
                        </View>
                      ) : <Button label={`Excluir despesa de ${money(exp.amount)}`} onPress={() => setDeleteId(exp.id)} disabled={closing || deleting} secondary />}
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </View>

          {!isClosed ? (
            <View style={{ gap: 10 }}>
              <Button label="Registrar despesa nesta viagem" onPress={() => onAddExpense(trip)} disabled={closing || deleting} />
              {!confirmingClose ? (
                <Button label="Encerrar viagem" onPress={() => { setDeleteId(null); setConfirmingClose(true) }} disabled={deleting} secondary />
              ) : (
                <View style={styles.notice}>
                  <Text style={styles.warning}>
                    Tem certeza que deseja encerrar a viagem? Ela será enviada para aprovação e não aceitará mais novas despesas.
                  </Text>
                  <Text style={styles.cardTitle}>{detail.expenses.length} despesas · {money(detail.total)}</Text>
                  <Button label={closing ? 'Encerrando...' : 'Confirmar encerramento'} onPress={() => void handleClose()} disabled={closing} />
                  <Button label="Cancelar" onPress={() => setConfirmingClose(false)} disabled={closing} secondary />
                </View>
              )}
            </View>
          ) : (
            <View style={styles.notice}>
              <Text style={styles.body}>{lockedTripNotice(currentStatus === 'aberta' ? 'encerrada' : currentStatus)}</Text>
            </View>
          )}
        </>
      ) : null}
    </Page>
  )
}

function ReceiptScreen({ trip, services, onBack, onContinue }: {
  trip: TripSummary
  services: TravelServices
  onBack(): void
  onContinue(attachment?: { objectKey?: string; receipt?: PreparedReceipt }): void
}) {
  const [receipt, setReceipt] = useState<PreparedReceipt | null>(null)
  const [objectKey, setObjectKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [cameraDenied, setCameraDenied] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState('')

  async function select(source: 'camera' | 'gallery') {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = source === 'camera' ? await services.media.capture() : await services.media.chooseFromGallery()
      if (result.kind === 'camera-denied') {
        setCameraDenied(true)
      } else if (result.kind === 'ready') {
        setReceipt(result.receipt)
        setObjectKey(null)
        setCameraDenied(false)
        setUnavailable(false)
        setProgress(0)
      }
    } catch (reason) {
      setError(message(reason))
    } finally {
      setBusy(false)
    }
  }

  async function upload() {
    if (!receipt || busy) return
    setBusy(true)
    setError('')
    setUnavailable(false)
    setProgress(0)
    try {
      setObjectKey(await services.receipts.upload(receipt, setProgress))
    } catch (reason) {
      setError(message(reason))
      if (isInvalidReceiptError(reason)) {
        // O servidor recusou o conteúdo e apagou o arquivo: reenviar a mesma foto (ou guardá-la
        // para enviar depois) não resolve. Some a prévia e a pessoa escolhe ou tira outra.
        setReceipt(null)
        setUnavailable(false)
      } else {
        setUnavailable(isApiUnavailableError(reason))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page title="Nota fiscal" subtitle={`Viagem: ${trip.origin_city}`} onBack={onBack}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Fotografe ou escolha uma imagem</Text>
        <Text style={styles.body}>Ao tocar em “Abrir câmera”, o aparelho pedirá permissão para fotografar a nota. A foto será comprimida antes do envio (máximo de 10 MB).</Text>
        <Button label="Abrir câmera" onPress={() => void select('camera')} disabled={busy} />
        <Button label="Escolher da galeria" onPress={() => void select('gallery')} disabled={busy} secondary />
        {cameraDenied ? <Text style={styles.warning}>Permissão da câmera negada. Você pode escolher a nota na galeria ou liberar a câmera nas configurações do aparelho.</Text> : null}
      </View>
      {receipt ? (
        <View style={styles.card}>
          <Image source={{ uri: receipt.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel="Prévia da nota fiscal" />
          <Text style={styles.body}>Imagem pronta • {(receipt.sizeBytes / 1024 / 1024).toFixed(2)} MB</Text>
          {busy ? <Text accessibilityLiveRegion="polite" style={styles.body}>Enviando: {Math.round(progress * 100)}%</Text> : null}
          {objectKey ? <Text accessibilityLiveRegion="polite" style={styles.success}>Nota enviada com sucesso. Você já pode registrar a despesa.</Text> : (
            <Button label={error ? 'Tentar enviar novamente' : 'Enviar nota'} onPress={() => void upload()} disabled={busy} />
          )}
        </View>
      ) : null}
      {error ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
      {objectKey ? <Button label="Continuar para despesa" onPress={() => onContinue({ objectKey })} /> : null}
      {receipt && !objectKey && unavailable && services.offline ? (
        <View style={styles.notice}>
          <Text style={styles.body}>Sem conexão. A nota pode ficar guardada neste aparelho e é enviada junto com a despesa quando a conexão voltar.</Text>
          <Button label="Guardar nota no aparelho e continuar" onPress={() => onContinue({ receipt })} disabled={busy} />
        </View>
      ) : null}
      {!objectKey ? (
        <View style={styles.notice}>
          <Text style={styles.body}>A política da sua empresa pode exigir nota fiscal. Sem anexo, a API poderá sinalizar alerta ou violação.</Text>
          <Button label="Continuar sem nota" onPress={() => onContinue()} disabled={busy} secondary />
        </View>
      ) : null}
    </Page>
  )
}

function ExpenseScreen({ trip, owner, objectKey, receipt, expense, services, onBack, onSaved, onQueued }: {
  trip: TripSummary
  owner: QueueOwner
  objectKey?: string
  /** Foto ainda só no aparelho (sem rede no envio); segue com a despesa na fila. */
  receipt?: PreparedReceipt
  expense?: TripExpenseItem
  services: TravelServices
  onBack(): void
  onSaved(result: ExpenseResult): void
  onQueued(): void
}) {
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [categoriesFromCache, setCategoriesFromCache] = useState(false)
  const [categoryId, setCategoryId] = useState(expense?.category_id ?? '')
  const [amountDigits, setAmountDigits] = useState(expense ? String(Math.round(Number(expense.amount) * 100)) : '')
  const [date, setDate] = useState(expense?.expense_date ?? localToday())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const categoryError = (reason: unknown) => isApiError(reason) && reason.status === 403
    ? 'A API ainda não permite que colaboradores consultem as categorias. Peça ao time do servidor para liberar GET /categories para este papel.'
    : message(reason)

  // Só o que `loadCategories` lê: o objeto `services` inteiro muda de identidade sem que isso importe.
  const expenseService = services.expenses
  const offline = services.offline

  async function reloadCategories() {
    setLoading(true)
    setError('')
    try {
      const result = await loadCategories({ expenses: expenseService, offline }, owner)
      setCategories(result.categories)
      setCategoriesFromCache(result.fromCache)
    } catch (reason) {
      setError(categoryError(reason))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    loadCategories({ expenses: expenseService, offline }, owner)
      .then((result) => {
        if (!active) return
        setCategories(result.categories)
        setCategoriesFromCache(result.fromCache)
      })
      .catch((reason: unknown) => { if (active) setError(categoryError(reason)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [expenseService, offline, owner])

  const amount = decimalFromDigits(amountDigits)
  const displayAmount = formatBrlDigits(amountDigits)
  // O servidor devolve a despesa já gravada para uma chave repetida, sem comparar o payload.
  // Por isso a chave só é reaproveitada no reenvio exato do mesmo payload (retry após
  // timeout); qualquer valor alterado depois da última tentativa recebe uma chave nova.
  const lastAttempt = useRef<{ signature: string; key: string } | null>(null)

  function idempotencyKeyFor(payload: { categoryId: string; amount: string; expenseDate: string; objectKey?: string }) {
    const signature = JSON.stringify([trip.id, payload.categoryId, payload.amount, payload.expenseDate, payload.objectKey ?? null])
    if (lastAttempt.current?.signature !== signature) {
      lastAttempt.current = { signature, key: newIdempotencyKey() }
    }
    return lastAttempt.current.key
  }

  // Guarda a despesa (e a foto, se ainda não subiu) na fila do aparelho com a mesma chave de
  // idempotência da tentativa online: se o pedido tiver chegado ao servidor, o reenvio só o repete.
  async function enqueue(input: { categoryId: string; amount: string; expenseDate: string; objectKey?: string }, key: string) {
    if (!offline) throw new Error('O modo offline não está disponível.')
    try {
      await offline.queue.enqueueExpense(owner, {
        tripId: trip.id,
        tripLabel: trip.origin_city,
        categoryId: input.categoryId,
        categoryName: categories.find((category) => category.id === input.categoryId)?.name ?? 'Categoria',
        amount: input.amount,
        expenseDate: input.expenseDate,
        idempotencyKey: key,
        objectKey: input.objectKey,
        receipt: input.objectKey ? undefined : receipt,
      })
    } catch {
      throw new Error('Sem conexão e não foi possível guardar a despesa neste aparelho. Libere espaço e tente novamente.')
    }
    onQueued()
  }

  async function save() {
    if (saving) return
    if (!categoryId) { setError('Selecione uma categoria da sua empresa.'); return }
    if (!categories.some((category) => category.id === categoryId)) { setError('Selecione uma categoria ativa da sua empresa.'); return }
    if (amount === null) { setError('Informe um valor maior que zero.'); return }
    if (!validIsoDate(date)) { setError('Selecione uma data válida.'); return }
    if (date > localToday()) { setError('A data da despesa não pode ser futura.'); return }
    if (date < trip.start_date) { setError('A data da despesa não pode ser anterior ao início da viagem.'); return }
    setSaving(true)
    setError('')
    try {
      const input = {
        tripId: trip.id,
        categoryId,
        amount,
        expenseDate: date,
        objectKey,
      }
      if (expense) {
        onSaved(await services.expenses.update(expense.id, input))
        return
      }
      const key = idempotencyKeyFor(input)
      // A viagem criada offline ainda não existe no servidor: a despesa espera na fila por ela.
      if (services.offline && isLocalTripId(trip.id)) {
        await enqueue(input, key)
        return
      }
      try {
        onSaved(await services.expenses.create({ ...input, idempotencyKey: key }))
      } catch (reason) {
        // Só a falta de conexão vai para a fila; recusa do servidor (validação, permissão) aparece aqui.
        if (services.offline && isApiUnavailableError(reason)) await enqueue(input, key)
        else throw reason
      }
    } catch (reason) {
      // A nota já está em outra despesa: dizer o que fazer, porque salvar de novo repetiria o 409.
      setError(isDuplicateReceiptError(reason)
        ? `${message(reason)} Volte, escolha outra foto ou continue sem nota.`
        : message(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page title={expense ? 'Editar despesa' : 'Nova despesa'} subtitle={`Viagem: ${trip.origin_city}`} onBack={onBack}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Dados da despesa</Text>
          <Text style={styles.label}>Categoria</Text>
          {loading ? <ActivityIndicator accessibilityLabel="Carregando categorias" color={theme.colors.primary} /> : null}
          {categoriesFromCache ? <Text style={styles.warning}>Sem conexão: categorias salvas neste aparelho.</Text> : null}
          {categories.map((category) => (
            <Pressable
              key={category.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: categoryId === category.id }}
              disabled={saving}
              onPress={() => setCategoryId(category.id)}
              style={[styles.category, categoryId === category.id && styles.categorySelected]}
            >
              <Text style={styles.body}>{category.name}</Text>
            </Pressable>
          ))}
          {expense && !loading && !categories.some((category) => category.id === expense.category_id) ? <Text style={styles.body}>A categoria original está inativa. Escolha uma categoria ativa para salvar a alteração.</Text> : null}
          <Text style={styles.label}>Valor em BRL</Text>
          <TextInput
            accessibilityLabel="Valor da despesa"
            keyboardType="number-pad"
            onChangeText={(value) => setAmountDigits(value.replace(/\D/g, '').slice(0, 12))}
            style={styles.input}
            value={displayAmount}
            editable={!saving}
          />
          <Text style={styles.label}>Data da despesa</Text>
          <DateField label="Data da despesa" value={date} onChange={setDate} disabled={saving} maximumDate={localToday()} />
          <Text style={styles.body}>
            {expense?.receipt
              ? 'O comprovante anexado será mantido.'
              : objectKey
                ? 'Nota fiscal enviada.'
                : receipt
                  ? 'A nota está guardada neste aparelho e será enviada quando houver conexão.'
                  : 'Sem nota fiscal. Se a política exigir comprovante, o resultado da API indicará o motivo.'}
          </Text>
          <Button label={saving ? 'Salvando...' : expense ? 'Salvar alterações' : 'Salvar despesa'} onPress={() => void save()} disabled={saving || loading || categories.length === 0} />
        </View>
        {error ? (
          <View style={styles.notice}>
            <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>
            {!loading && categories.length === 0 ? <Button label="Tentar carregar categorias" onPress={() => void reloadCategories()} secondary /> : null}
          </View>
        ) : null}
      </Page>
    </KeyboardAvoidingView>
  )
}

function ReceiptTracking({ result, services, polling, onReview }: {
  result: ExpenseResult
  services: TravelServices
  polling: OcrPolling
  onReview(): void
}) {
  const tracking = useOcrStatusPolling({
    expenseId: result.id,
    initial: receiptStatus({ status: result.status, ocrStatus: result.ocrStatus }),
    ocr: services.ocr,
    intervalMs: polling.intervalMs,
    maxAttempts: polling.maxAttempts,
  })
  if (tracking.status === 'sem-nota') return null
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Nota fiscal</Text>
      <View style={styles.row}>
        <ReceiptStatusBadge status={tracking.status} />
        {isProcessing(tracking.status) && !tracking.gaveUp ? (
          <ActivityIndicator accessibilityLabel="Lendo a nota fiscal" color={theme.colors.primary} />
        ) : null}
      </View>
      <Text accessibilityLiveRegion="polite" style={styles.body}>{RECEIPT_STATUS_COPY[tracking.status].description}</Text>
      {tracking.gaveUp ? (
        <Text style={styles.body}>A leitura está demorando mais que o normal. Você pode sair desta tela; o status aparece no detalhe da viagem.</Text>
      ) : null}
      {tracking.status === 'revisar' ? <Button label="Conferir dados da nota" onPress={onReview} /> : null}
      {isProcessing(tracking.status) ? (
        <Button
          label={tracking.refreshing ? 'Atualizando...' : 'Atualizar status'}
          onPress={() => void tracking.refresh()}
          disabled={tracking.refreshing}
          secondary
        />
      ) : null}
      {tracking.error ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{tracking.error}</Text> : null}
    </View>
  )
}

function ResultScreen({ result, services, polling, onReview, onDone, edited = false }: {
  result: ExpenseResult
  services: TravelServices
  polling: OcrPolling
  onReview(): void
  onDone(): void
  edited?: boolean
}) {
  const receiptRequired = result.policyReasons.some((reason) => /nota|comprovante|recibo/i.test(reason))
  const details = {
    conforme: { label: 'Conforme', style: styles.conforme, text: 'Esta despesa está de acordo com a política.' },
    alerta: { label: 'Alerta', style: styles.alerta, text: 'A despesa foi registrada com pontos de atenção.' },
    violacao: { label: 'Violação', style: styles.violacao, text: 'A despesa foi registrada com violação da política.' },
  }[result.policyStatus]

  return (
    <Page title={edited ? 'Despesa atualizada' : 'Despesa registrada'} subtitle="Confira a avaliação da política da empresa">
      <View style={styles.card}>
        <Text accessibilityRole="header" style={[styles.resultTitle, details.style]}>{details.label}</Text>
        <Text style={styles.body}>{details.text}</Text>
        {receiptRequired ? <Text style={styles.warning}>A política exige atenção ao comprovante desta despesa. Confira o motivo informado pela API abaixo.</Text> : null}
        {result.policyReasons.map((reason, index) => <Text key={`${index}-${reason}`} style={styles.body}>• {reason}</Text>)}
      </View>
      <ReceiptTracking result={result} services={services} polling={polling} onReview={onReview} />
      <Button label="Voltar à viagem" onPress={onDone} />
    </Page>
  )
}

export function MobileWorkspace({ user, onLogout, services = defaultServices, polling = defaultPolling }: {
  user: AuthUser
  onLogout(): Promise<void>
  services?: TravelServices
  polling?: OcrPolling
}) {
  const [stack, setStack] = useState<Route[]>([{ name: 'trips' }])
  const route = stack[stack.length - 1] ?? { name: 'trips' }
  const owner = useMemo<QueueOwner>(() => ({ userId: user.id, tenantId: user.tenantId ?? '' }), [user.id, user.tenantId])
  const offline = services.offline
  const goBack = () => setStack((current) => current.length > 1 ? current.slice(0, -1) : current)
  const push = (next: Route) => setStack((current) => [...current, next])

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length <= 1) return false
      goBack()
      return true
    })
    return () => subscription.remove()
  }, [stack.length])

  // A fila sincroniza quando a rede volta e a cada minuto enquanto houver pendência.
  useEffect(() => offline?.queue.start(owner), [offline, owner])

  // Guarda categorias e viagens enquanto há rede: sem elas o formulário de despesa não abre offline.
  useEffect(() => {
    if (!offline) return
    void loadCategories(services, owner).catch(() => undefined)
  }, [offline, services, owner])

  if (route.name === 'notifications' && services.notifications) {
    return (
      <NotificationsScreen
        notifications={services.notifications}
        trips={services.trips}
        onBack={goBack}
        onOpenTrip={(trip) => push({ name: 'trip-detail', trip })}
      />
    )
  }
  if (route.name === 'new-trip') {
    return (
      <NewTripScreen
        services={services}
        owner={owner}
        onBack={goBack}
        onSaved={() => {
          setStack([{ name: 'trips' }])
        }}
        onQueued={() => setStack([{ name: 'trips' }, {
          name: 'queued',
          title: 'Viagem salva no aparelho',
          text: 'Sem conexão, a viagem ficou guardada neste aparelho e será enviada automaticamente quando a conexão voltar. Você já pode registrar despesas nela.',
        }])}
      />
    )
  }
  if (route.name === 'trip-detail') {
    return (
      <TripDetailScreen
        trip={route.trip}
        owner={owner}
        services={services}
        polling={polling}
        onBack={goBack}
        onAddExpense={(trip) => push({ name: 'receipt', trip })}
        onReview={(expenseId) => push({ name: 'ocr-review', trip: route.trip, expenseId })}
        onEditExpense={(expense) => push({ name: 'edit-expense', trip: route.trip, expense })}
      />
    )
  }
  if (route.name === 'receipt') {
    return <ReceiptScreen trip={route.trip} services={services} onBack={goBack} onContinue={(attachment) => push({ name: 'expense', trip: route.trip, ...attachment })} />
  }
  if (route.name === 'expense') {
    return (
      <ExpenseScreen
        trip={route.trip}
        owner={owner}
        objectKey={route.objectKey}
        receipt={route.receipt}
        services={services}
        onBack={goBack}
        onSaved={(result) => setStack([{ name: 'trips' }, { name: 'result', trip: route.trip, result }])}
        onQueued={() => setStack([{ name: 'trips' }, {
          name: 'queued',
          title: 'Despesa salva no aparelho',
          text: 'Sem conexão, a despesa ficou guardada neste aparelho e será enviada automaticamente quando a conexão voltar. Acompanhe o envio em "Pendências de envio".',
        }])}
      />
    )
  }
  if (route.name === 'edit-expense') {
    return <ExpenseScreen trip={route.trip} owner={owner} expense={route.expense} services={services} onBack={goBack} onSaved={(result) => setStack([{ name: 'trips' }, { name: 'result', trip: route.trip, result, edited: true }])} onQueued={goBack} />
  }
  if (route.name === 'queued') {
    return (
      <Page title={route.title} subtitle="Registro offline">
        <View style={styles.card}>
          <Text accessibilityLiveRegion="polite" style={styles.body}>{route.text}</Text>
        </View>
        <Button label="Voltar às viagens" onPress={() => setStack([{ name: 'trips' }])} />
      </Page>
    )
  }
  if (route.name === 'result') {
    return (
      <ResultScreen
        result={route.result}
        edited={route.edited}
        services={services}
        polling={polling}
        onReview={() => push({ name: 'ocr-review', trip: route.trip, expenseId: route.result.id })}
        onDone={() => setStack([{ name: 'trips' }, { name: 'trip-detail', trip: route.trip }])}
      />
    )
  }
  if (route.name === 'ocr-review') {
    return (
      <OcrReviewScreen
        expenseId={route.expenseId}
        trip={route.trip}
        ocr={services.ocr}
        expenses={services.expenses}
        onBack={goBack}
        onDone={() => setStack((current) => {
          // Volta para o detalhe da viagem (recarregado ao montar); a partir do resultado, abre o detalhe.
          const detailIndex = current.findIndex((item) => item.name === 'trip-detail')
          return detailIndex >= 0
            ? current.slice(0, detailIndex + 1)
            : [{ name: 'trips' }, { name: 'trip-detail', trip: route.trip }]
        })}
      />
    )
  }
  return (
    <TripsScreen
      user={user}
      owner={owner}
      services={services}
      onSelect={(trip) => push({ name: 'receipt', trip })}
      onOpenDetail={(trip) => push({ name: 'trip-detail', trip })}
      onNewTrip={() => push({ name: 'new-trip' })}
      onOpenNotifications={() => push({ name: 'notifications' })}
      onLogout={onLogout}
    />
  )
}
