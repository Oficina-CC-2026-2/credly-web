import { useEffect, useRef, useState } from 'react'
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
import { ApiError } from '../auth/errors'
import { theme } from '../theme'
import { Button, Page, message, styles } from './ui'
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
import { money, shortDate, shortInstant } from './format'

export type TravelServices = {
  trips: TripService
  expenses: ExpenseService
  media: ReceiptMedia
  receipts: ReceiptUploader
  ocr: OcrService
  /** Avisos de aprovação e rejeição; sem ele a tela de avisos não é oferecida. */
  notifications?: NotificationService
}

export type OcrPolling = { intervalMs: number; maxAttempts: number }

const defaultServices: TravelServices = {
  trips: tripService,
  expenses: expenseService,
  media: receiptMedia,
  receipts: receiptUploader,
  ocr: ocrService,
  notifications: notificationService,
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
  | { name: 'expense'; trip: TripSummary; objectKey?: string }
  | { name: 'edit-expense'; trip: TripSummary; expense: TripExpenseItem }
  | { name: 'result'; trip: TripSummary; result: ExpenseResult; edited?: boolean }
  | { name: 'ocr-review'; trip: TripSummary; expenseId: string }
  | { name: 'notifications' }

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

function TripsScreen({ user, services, onSelect, onOpenDetail, onNewTrip, onOpenNotifications, onLogout }: {
  user: AuthUser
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
  const notifications = services.notifications

  // Contagem de avisos não lidos no botão; se falhar, o botão continua sem número.
  useEffect(() => {
    if (!notifications) return undefined
    let active = true
    notifications.list({ unreadOnly: true, page: 1, pageSize: 1 })
      .then((result) => { if (active) setUnreadNotices(result.unreadCount) })
      .catch(() => { /* sem contagem */ })
    return () => { active = false }
  }, [notifications])

  async function reload() {
    setLoading(true)
    setError('')
    try {
      setTrips(await services.trips.list())
    } catch (reason) {
      setError(message(reason))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    services.trips.list()
      .then((items) => { if (active) setTrips(items) })
      .catch((reason: unknown) => { if (active) setError(message(reason)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [services.trips])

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
      {error ? (
        <View style={styles.notice}>
          <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
          <Button label="Tentar carregar novamente" onPress={() => void reload()} secondary />
        </View>
      ) : null}
      {!loading && !error && trips.length === 0 ? (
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
          <TripTotal trip={trip} service={services.trips} />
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

function NewTripScreen({ services, onBack, onSaved }: {
  services: TravelServices
  onBack(): void
  onSaved(trip: TripSummary): void
}) {
  const [originCity, setOriginCity] = useState('')
  const [startDate, setStartDate] = useState(localToday())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSave() {
    if (!originCity.trim()) {
      setError('Informe a cidade de origem.')
      return
    }
    if (!validIsoDate(startDate)) {
      setError('Informe uma data de início válida no formato AAAA-MM-DD.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const created = await services.trips.create({
        origin_city: originCity.trim(),
        start_date: startDate,
      })
      onSaved(created)
    } catch (reason) {
      setError(message(reason))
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
        <Text style={styles.label}>Data de início (AAAA-MM-DD)</Text>
        <TextInput
          accessibilityLabel="Data de início"
          placeholder="AAAA-MM-DD"
          placeholderTextColor="#9ca3af"
          value={startDate}
          onChangeText={(v) => { setStartDate(v); setError('') }}
          style={styles.input}
          editable={!busy}
        />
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
    </View>
  )
}

function TripDetailScreen({ trip, services, polling, onBack, onAddExpense, onEditExpense, onReview }: {
  trip: TripSummary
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

  async function loadDetail() {
    setLoading(true)
    setError('')
    try {
      setDetail(await services.trips.get(trip.id))
    } catch (reason) {
      setError(message(reason))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    services.trips.get(trip.id)
      .then((d) => { if (active) setDetail(d) })
      .catch((reason: unknown) => { if (active) setError(message(reason)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [trip.id, services.trips])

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
  onContinue(objectKey?: string): void
}) {
  const [receipt, setReceipt] = useState<PreparedReceipt | null>(null)
  const [objectKey, setObjectKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [cameraDenied, setCameraDenied] = useState(false)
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
    setProgress(0)
    try {
      setObjectKey(await services.receipts.upload(receipt, setProgress))
    } catch (reason) {
      setError(message(reason))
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
      {objectKey ? <Button label="Continuar para despesa" onPress={() => onContinue(objectKey)} /> : null}
      {!objectKey ? (
        <View style={styles.notice}>
          <Text style={styles.body}>A política da sua empresa pode exigir nota fiscal. Sem anexo, a API poderá sinalizar alerta ou violação.</Text>
          <Button label="Continuar sem nota" onPress={() => onContinue()} disabled={busy} secondary />
        </View>
      ) : null}
    </Page>
  )
}

function ExpenseScreen({ trip, objectKey, expense, services, onBack, onSaved }: {
  trip: TripSummary
  objectKey?: string
  expense?: TripExpenseItem
  services: TravelServices
  onBack(): void
  onSaved(result: ExpenseResult): void
}) {
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [categoryId, setCategoryId] = useState(expense?.category_id ?? '')
  const [amountDigits, setAmountDigits] = useState(expense ? String(Math.round(Number(expense.amount) * 100)) : '')
  const [date, setDate] = useState(expense?.expense_date ?? localToday())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function loadCategories() {
    setLoading(true)
    setError('')
    try {
      setCategories(await services.expenses.listCategories())
    } catch (reason) {
      setError(reason instanceof ApiError && reason.status === 403
        ? 'A API ainda não permite que colaboradores consultem as categorias. Peça ao time do servidor para liberar GET /categories para este papel.'
        : message(reason))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    services.expenses.listCategories()
      .then((items) => { if (active) setCategories(items) })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof ApiError && reason.status === 403
          ? 'A API ainda não permite que colaboradores consultem as categorias. Peça ao time do servidor para liberar GET /categories para este papel.'
          : message(reason))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [services.expenses])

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

  async function save() {
    if (saving) return
    if (!categoryId) { setError('Selecione uma categoria da sua empresa.'); return }
    if (!categories.some((category) => category.id === categoryId)) { setError('Selecione uma categoria ativa da sua empresa.'); return }
    if (amount === null) { setError('Informe um valor maior que zero.'); return }
    if (!validIsoDate(date)) { setError('Informe uma data válida no formato AAAA-MM-DD.'); return }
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
      const result = expense
        ? await services.expenses.update(expense.id, input)
        : await services.expenses.create({ ...input, idempotencyKey: idempotencyKeyFor(input) })
      onSaved(result)
    } catch (reason) {
      setError(message(reason))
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
          <Text style={styles.label}>Data da despesa (AAAA-MM-DD)</Text>
          <TextInput accessibilityLabel="Data da despesa" onChangeText={setDate} style={styles.input} value={date} editable={!saving} />
          <Text style={styles.body}>{expense?.receipt ? 'O comprovante anexado será mantido.' : objectKey ? 'Nota fiscal enviada.' : 'Sem nota fiscal. Se a política exigir comprovante, o resultado da API indicará o motivo.'}</Text>
          <Button label={saving ? 'Salvando...' : expense ? 'Salvar alterações' : 'Salvar despesa'} onPress={() => void save()} disabled={saving || loading || categories.length === 0} />
        </View>
        {error ? (
          <View style={styles.notice}>
            <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>
            {!loading && categories.length === 0 ? <Button label="Tentar carregar categorias" onPress={() => void loadCategories()} secondary /> : null}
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
        onBack={goBack}
        onSaved={() => {
          setStack([{ name: 'trips' }])
        }}
      />
    )
  }
  if (route.name === 'trip-detail') {
    return (
      <TripDetailScreen
        trip={route.trip}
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
    return <ReceiptScreen trip={route.trip} services={services} onBack={goBack} onContinue={(objectKey) => push({ name: 'expense', trip: route.trip, objectKey })} />
  }
  if (route.name === 'expense') {
    return <ExpenseScreen trip={route.trip} objectKey={route.objectKey} services={services} onBack={goBack} onSaved={(result) => setStack([{ name: 'trips' }, { name: 'result', trip: route.trip, result }])} />
  }
  if (route.name === 'edit-expense') {
    return <ExpenseScreen trip={route.trip} expense={route.expense} services={services} onBack={goBack} onSaved={(result) => setStack([{ name: 'trips' }, { name: 'result', trip: route.trip, result, edited: true }])} />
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
      services={services}
      onSelect={(trip) => push({ name: 'receipt', trip })}
      onOpenDetail={(trip) => push({ name: 'trip-detail', trip })}
      onNewTrip={() => push({ name: 'new-trip' })}
      onOpenNotifications={() => push({ name: 'notifications' })}
      onLogout={onLogout}
    />
  )
}
