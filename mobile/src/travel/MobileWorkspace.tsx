import { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import type { AuthUser } from '../auth/types'
import { ApiError } from '../auth/errors'
import { theme } from '../theme'
import { ExpenseSubmissionUncertainError, expenseService, type ExpenseCategory, type ExpenseResult, type ExpenseService } from './expense-service'
import { receiptMedia, type PreparedReceipt, type ReceiptMedia } from './receipt-media'
import { receiptUploader, type ReceiptUploader } from './receipt-service'
import { decimalFromDigits, formatBrlDigits, localToday, validIsoDate } from './expense-validation'
import { tripService, type TripService, type TripSummary } from './trip-service'

export type TravelServices = {
  trips: TripService
  expenses: ExpenseService
  media: ReceiptMedia
  receipts: ReceiptUploader
}

const defaultServices: TravelServices = {
  trips: tripService,
  expenses: expenseService,
  media: receiptMedia,
  receipts: receiptUploader,
}

type ReceiptDraft = { receipt: PreparedReceipt | null; objectKey: string | null }
type ExpenseDraft = { categoryId: string; amountDigits: string; date: string; uncertain: boolean }
const newExpenseDraft = (): ExpenseDraft => ({ categoryId: '', amountDigits: '', date: localToday(), uncertain: false })

type Route =
  | { name: 'trips' }
  | { name: 'receipt'; trip: TripSummary }
  | { name: 'expense'; trip: TripSummary; objectKey?: string }
  | { name: 'result'; trip: TripSummary; result: ExpenseResult }

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível concluir a operação. Tente novamente.'
}

function Button({ label, onPress, disabled = false, secondary = false }: {
  label: string
  onPress(): void
  disabled?: boolean
  secondary?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.secondaryButton, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  )
}

function Page({ title, subtitle, children, onBack }: {
  title: string
  subtitle?: string
  children: React.ReactNode
  onBack?: () => void
}) {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {onBack ? <Button label="Voltar" onPress={onBack} secondary /> : null}
        <Text style={styles.eyebrow}>Credly • Colaborador</Text>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        {children}
      </ScrollView>
    </SafeAreaView>
  )
}

function TripsScreen({ user, services, onSelect, onLogout }: {
  user: AuthUser
  services: TravelServices
  onSelect(trip: TripSummary): void
  onLogout(): Promise<void>
}) {
  const [trips, setTrips] = useState<TripSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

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
    <Page title="Minhas viagens" subtitle={`Olá, ${user.name}. Selecione uma viagem aberta para registrar uma despesa.`}>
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
          <Text style={styles.body}>Quando você abrir uma viagem, ela aparecerá aqui. A abertura de viagens faz parte da S4-12.</Text>
        </View>
      ) : null}
      {trips.map((trip) => (
        <View key={trip.id} style={styles.card}>
          <Text style={styles.cardTitle}>{trip.origin_city}</Text>
          <Text style={styles.body}>Início: {trip.start_date} • Aberta</Text>
          <Button label={`Registrar despesa em ${trip.origin_city}`} onPress={() => onSelect(trip)} />
        </View>
      ))}
      <Button label="Sair com segurança" onPress={() => void onLogout()} secondary />
    </Page>
  )
}

function ReceiptScreen({ trip, services, onBack, onContinue, draft, updateDraft, setNavigationLocked }: {
  draft: ReceiptDraft
  updateDraft(draft: ReceiptDraft): void
  setNavigationLocked(locked: boolean): void
  trip: TripSummary
  services: TravelServices
  onBack(): void
  onContinue(objectKey?: string): void
}) {
  const { receipt, objectKey } = draft
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [cameraDenied, setCameraDenied] = useState(false)
  const [cameraBlocked, setCameraBlocked] = useState(false)
  const [error, setError] = useState('')

  async function select(source: 'camera' | 'gallery') {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setNavigationLocked(true)
    setError('')
    try {
      const result = source === 'camera' ? await services.media.capture() : await services.media.chooseFromGallery()
      if (result.kind === 'camera-denied') {
        setCameraDenied(true)
        setCameraBlocked(result.canAskAgain === false)
      } else if (result.kind === 'ready') {
        updateDraft({ receipt: result.receipt, objectKey: null })
        setCameraDenied(false)
        setProgress(0)
      }
    } catch (reason) {
      setError(message(reason))
    } finally {
      busyRef.current = false
      setBusy(false)
      setUploading(false)
      setNavigationLocked(false)
    }
  }

  async function upload() {
    if (!receipt || objectKey || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setNavigationLocked(true)
    setError('')
    setProgress(0)
    setUploading(true)
    try {
      const key = await services.receipts.upload(receipt, setProgress)
      updateDraft({ receipt, objectKey: key })
    } catch (reason) {
      setError(message(reason))
    } finally {
      busyRef.current = false
      setBusy(false)
      setUploading(false)
      setNavigationLocked(false)
    }
  }

  return (
    <Page title="Nota fiscal" subtitle={`Viagem: ${trip.origin_city}`} onBack={busy ? undefined : onBack}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Fotografe ou escolha uma imagem</Text>
        <Text style={styles.body}>Ao tocar em “Abrir câmera”, o aparelho pedirá permissão para fotografar a nota. A foto será comprimida antes do envio (máximo de 10 MB).</Text>
        <Button label="Abrir câmera" onPress={() => void select('camera')} disabled={busy} />
        <Button label="Escolher da galeria" onPress={() => void select('gallery')} disabled={busy} secondary />
        {cameraDenied ? <Text style={styles.warning}>Permissão da câmera negada. Você pode escolher a nota na galeria ou liberar a câmera nas configurações do aparelho.</Text> : null}
        {cameraBlocked ? <Button label="Abrir configurações do aparelho" onPress={() => { void Linking.openSettings().catch(() => setError('Abra as configurações do aparelho para liberar a câmera, ou use a galeria.')) }} secondary /> : null}
      </View>
      {busy && !uploading ? <Text accessibilityLiveRegion="polite" style={styles.body}>Preparando imagem da nota...</Text> : null}
      {receipt ? (
        <View style={styles.card}>
          <Image source={{ uri: receipt.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel="Prévia da nota fiscal" />
          <Text style={styles.body}>Imagem pronta • {(receipt.sizeBytes / 1024 / 1024).toFixed(2)} MB</Text>
          {uploading ? <Text accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }} accessibilityLiveRegion="polite" style={styles.body}>Enviando: {Math.round(progress * 100)}%</Text> : null}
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

function ExpenseScreen({ trip, objectKey, services, onBack, onSaved, onReconciled, draft, updateDraft, setNavigationLocked }: {
  draft: ExpenseDraft
  updateDraft(draft: ExpenseDraft): void
  setNavigationLocked(locked: boolean): void
  trip: TripSummary
  objectKey?: string
  services: TravelServices
  onBack(): void
  onSaved(result: ExpenseResult): void
  onReconciled(): void
}) {
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const { categoryId, amountDigits, date, uncertain } = draft
  const savingRef = useRef(false)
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
        ? 'Seu acesso às categorias não está autorizado. Contate o administrador da empresa.'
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
          ? 'Seu acesso às categorias não está autorizado. Contate o administrador da empresa.'
          : message(reason))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [services.expenses])

  const amount = decimalFromDigits(amountDigits)
  const displayAmount = formatBrlDigits(amountDigits)

  async function save() {
    if (savingRef.current || uncertain) return
    if (!categories.some((category) => category.active && category.id === categoryId)) { setError('Selecione uma categoria da sua empresa.'); return }
    if (!amount) { setError('Informe um valor maior que zero.'); return }
    if (!validIsoDate(date)) { setError('Informe uma data válida no formato AAAA-MM-DD.'); return }
    if (date < trip.start_date) { setError('A data da despesa não pode ser anterior ao início da viagem.'); return }
    savingRef.current = true
    setNavigationLocked(true)
    setSaving(true)
    setError('')
    try {
      const result = await services.expenses.create({
        tripId: trip.id,
        categoryId,
        amount,
        expenseDate: date,
        objectKey,
      })
      onSaved(result)
    } catch (reason) {
      if (reason instanceof ExpenseSubmissionUncertainError) updateDraft({ ...draft, uncertain: true })
      setError(message(reason))
    } finally {
      savingRef.current = false
      setNavigationLocked(false)
      setSaving(false)
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page title="Nova despesa" subtitle={`Viagem: ${trip.origin_city}`} onBack={saving || uncertain ? undefined : onBack}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Dados da despesa</Text>
          <Text style={styles.label}>Categoria</Text>
          {loading ? <ActivityIndicator accessibilityLabel="Carregando categorias" color={theme.colors.primary} /> : null}
          {categories.map((category) => (
            <Pressable
              key={category.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: categoryId === category.id }}
              disabled={saving || uncertain}
              onPress={() => updateDraft({ ...draft, categoryId: category.id })}
              style={[styles.category, categoryId === category.id && styles.categorySelected]}
            >
              <Text style={styles.body}>{category.name}</Text>
            </Pressable>
          ))}
          <Text style={styles.label}>Valor em BRL</Text>
          <TextInput
            accessibilityLabel="Valor da despesa"
            keyboardType="number-pad"
            editable={!saving && !uncertain}
            onChangeText={(value) => updateDraft({ ...draft, amountDigits: value.replace(/\D/g, '').slice(0, 12) })}
            style={styles.input}
            value={displayAmount}
          />
          <Text style={styles.label}>Data da despesa (AAAA-MM-DD)</Text>
          <TextInput accessibilityLabel="Data da despesa" editable={!saving && !uncertain} onChangeText={(value) => updateDraft({ ...draft, date: value })} style={styles.input} value={date} />
          <Text style={styles.body}>{objectKey ? 'Nota fiscal enviada.' : 'Sem nota fiscal. Se a política exigir comprovante, o resultado da API indicará o motivo.'}</Text>
          <Button label={saving ? 'Salvando...' : 'Salvar despesa'} onPress={() => void save()} disabled={saving || uncertain || loading || categories.length === 0} />
        </View>
        {uncertain ? <Text accessibilityLiveRegion="assertive" style={styles.warning}>Envio sem confirmação: não lance a mesma despesa novamente. Confira o registro com o responsável antes de iniciar outro lançamento.</Text> : null}
        {uncertain ? <Button label="Já conferi o registro: voltar às viagens" onPress={onReconciled} secondary /> : null}
        {!loading && !categories.length && !error ? <Text style={styles.warning}>Sua empresa não tem categorias ativas disponíveis. Contate o administrador.</Text> : null}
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

function ResultScreen({ result, onDone }: { result: ExpenseResult; onDone(): void }) {
  const receiptRequired = result.policyReasons.some((reason) => /nota|comprovante|recibo/i.test(reason))
  const details = {
    conforme: { label: 'Conforme', style: styles.conforme, text: 'Esta despesa está de acordo com a política.' },
    alerta: { label: 'Alerta', style: styles.alerta, text: 'A despesa foi registrada com pontos de atenção.' },
    violacao: { label: 'Violação', style: styles.violacao, text: 'A despesa foi registrada com violação da política.' },
  }[result.policyStatus]

  return (
    <Page title="Despesa registrada" subtitle="Resultado devolvido pela API da política">
      <View style={styles.card}>
        <Text accessibilityRole="header" style={[styles.resultTitle, details.style]}>{details.label}</Text>
        <Text style={styles.body}>{details.text}</Text>
        {receiptRequired ? <Text style={styles.warning}>Comprovante: confira abaixo a exigência e o motivo retornados pela política da empresa.</Text> : null}
        {result.policyReasons.map((reason, index) => <Text key={`${index}-${reason}`} style={styles.body}>• {reason}</Text>)}
        {result.ocrStatus ? <Text style={styles.body}>Leitura da nota: {result.ocrStatus}</Text> : null}
      </View>
      <Button label="Voltar às viagens" onPress={onDone} />
    </Page>
  )
}

export function MobileWorkspace({ user, onLogout, services = defaultServices }: {
  user: AuthUser
  onLogout(): Promise<void>
  services?: TravelServices
}) {
  const [stack, setStack] = useState<Route[]>([{ name: 'trips' }])
  const [receiptDraft, setReceiptDraft] = useState<ReceiptDraft>({ receipt: null, objectKey: null })
  const [expenseDraft, setExpenseDraft] = useState<ExpenseDraft>(newExpenseDraft)
  const [navigationLocked, setNavigationLocked] = useState(false)
  const route = stack[stack.length - 1] ?? { name: 'trips' }
  const goBack = () => setStack((current) => current.length > 1 ? current.slice(0, -1) : current)
  const push = (next: Route) => setStack((current) => [...current, next])

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigationLocked || (route.name === 'expense' && expenseDraft.uncertain)) return true
      if (stack.length <= 1) return false
      goBack()
      return true
    })
    return () => subscription.remove()
  }, [stack.length, navigationLocked, route.name, expenseDraft.uncertain])

  if (route.name === 'receipt') {
    return <ReceiptScreen draft={receiptDraft} updateDraft={setReceiptDraft} setNavigationLocked={setNavigationLocked} trip={route.trip} services={services} onBack={goBack} onContinue={(objectKey) => push({ name: 'expense', trip: route.trip, objectKey })} />
  }
  if (route.name === 'expense') {
    return <ExpenseScreen onReconciled={() => setStack([{ name: 'trips' }])} draft={expenseDraft} updateDraft={setExpenseDraft} setNavigationLocked={setNavigationLocked} trip={route.trip} objectKey={route.objectKey} services={services} onBack={goBack} onSaved={(result) => setStack([{ name: 'trips' }, { name: 'result', trip: route.trip, result }])} />
  }
  if (route.name === 'result') {
    return <ResultScreen result={route.result} onDone={() => setStack([{ name: 'trips' }])} />
  }
  return <TripsScreen user={user} services={services} onSelect={(trip) => { setReceiptDraft({ receipt: null, objectKey: null }); setExpenseDraft(newExpenseDraft()); push({ name: 'receipt', trip }) }} onLogout={onLogout} />
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: '#f7f8ff' },
  page: { flexGrow: 1, padding: 20, gap: 14, backgroundColor: '#f7f8ff' },
  eyebrow: { color: theme.colors.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  title: { color: theme.colors.ink, fontSize: 28, fontWeight: '700' },
  subtitle: { color: theme.colors.secondary, fontSize: 14, lineHeight: 21 },
  card: { padding: 18, gap: 12, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: '#dfe3f8' },
  cardTitle: { color: theme.colors.ink, fontSize: 18, fontWeight: '700' },
  body: { color: '#4b5563', fontSize: 14, lineHeight: 21 },
  label: { color: theme.colors.ink, fontSize: 13, fontWeight: '600' },
  notice: { padding: 14, gap: 10, borderRadius: 12, backgroundColor: '#eef0ff' },
  warning: { color: '#925a00', fontSize: 13, lineHeight: 19 },
  error: { color: theme.colors.error, fontSize: 13, lineHeight: 20 },
  success: { color: '#16734a', fontSize: 13, lineHeight: 20, fontWeight: '700' },
  button: { minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: theme.colors.primary },
  secondaryButton: { backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.primary },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  secondaryButtonText: { color: theme.colors.primary },
  preview: { height: 260, width: '100%', backgroundColor: '#f7f8ff' },
  category: { padding: 12, borderWidth: 1, borderColor: '#dfe3f8', borderRadius: 10 },
  categorySelected: { borderColor: theme.colors.primary, backgroundColor: '#eef0ff' },
  input: { minHeight: 48, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: 12, color: theme.colors.ink },
  resultTitle: { fontSize: 22, fontWeight: '700' },
  conforme: { color: '#16734a' },
  alerta: { color: '#925a00' },
  violacao: { color: theme.colors.error },
})
