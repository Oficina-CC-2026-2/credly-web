import { useEffect, useMemo, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { randomUUID } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import * as ImagePicker from 'expo-image-picker'
import { expenseApi, type ExpenseApi } from '../expenses/expense-api'
import { offlineExpenseSync, type OfflineExpenseSync } from '../expenses/offline-sync'
import { pendingExpenseStore } from '../expenses/pending-expense-store'
import type { ExpenseCategory, OpenTrip, PendingExpense, PendingExpenseStore, SyncedExpense } from '../expenses/types'
import { theme } from '../theme'

const REFERENCE_KEY = '@credly/expense-reference/v1'

function brlFromDigits(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 14)
  return digits ? (Number(digits) / 100).toFixed(2) : ''
}

function brlLabel(value: string) {
  if (!value) return 'R$ 0,00'
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

type Props = {
  api?: ExpenseApi
  store?: PendingExpenseStore
  sync?: OfflineExpenseSync
}

export function ExpenseRegistrationScreen({
  api = expenseApi, store = pendingExpenseStore, sync = offlineExpenseSync,
}: Props) {
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [trips, setTrips] = useState<OpenTrip[]>([])
  const [tripId, setTripId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [amount, setAmount] = useState('')
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10))
  const [receipt, setReceipt] = useState<{ uri: string; size: number } | null>(null)
  const [pending, setPending] = useState<PendingExpense[]>([])
  const [result, setResult] = useState<SyncedExpense | null>(null)
  const [message, setMessage] = useState('')

  useEffect(() => store.subscribe(setPending), [store])
  useEffect(() => sync.start(), [sync])
  useEffect(() => sync.onResult(setResult), [sync])
  useEffect(() => {
    let active = true
    Promise.all([api.categories(), api.openTrips()])
      .then(async ([loadedCategories, loadedTrips]) => {
        if (!active) return
        setCategories(loadedCategories); setTrips(loadedTrips)
        setCategoryId((current) => current || loadedCategories[0]?.id || '')
        setTripId((current) => current || loadedTrips[0]?.id || '')
        await AsyncStorage.setItem(REFERENCE_KEY, JSON.stringify({ categories: loadedCategories, trips: loadedTrips }))
      })
      .catch(async () => {
        const cached = await AsyncStorage.getItem(REFERENCE_KEY)
        if (!active || !cached) return
        const parsed = JSON.parse(cached) as { categories: ExpenseCategory[]; trips: OpenTrip[] }
        setCategories(parsed.categories); setTrips(parsed.trips)
        setCategoryId((current) => current || parsed.categories[0]?.id || '')
        setTripId((current) => current || parsed.trips[0]?.id || '')
      })
    return () => { active = false }
  }, [api])

  const selectedCategory = useMemo(
    () => categories.find((item) => item.id === categoryId), [categories, categoryId],
  )

  async function photograph() {
    const permission = await ImagePicker.requestCameraPermissionsAsync()
    if (!permission.granted) return Alert.alert('Câmera necessária', 'Autorize a câmera para fotografar a nota.')
    const picked = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
    if (picked.canceled || !picked.assets[0]) return
    const source = new File(picked.assets[0].uri)
    const directory = new Directory(Paths.document, 'pending-receipts')
    directory.create({ idempotent: true, intermediates: true })
    const destination = new File(directory, `${randomUUID()}.jpg`)
    await source.copy(destination)
    setReceipt({ uri: destination.uri, size: destination.size })
  }

  async function enqueue() {
    if (!tripId || !categoryId || !amount || !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
      setMessage('Preencha viagem, categoria, valor e data.')
      return
    }
    const id = randomUUID()
    await store.save({
      localId: id,
      tripId, categoryId, amount, expenseDate,
      receiptUri: receipt?.uri ?? null,
      receiptContentType: 'image/jpeg',
      receiptSizeBytes: receipt?.size ?? 0,
      idempotencyKey: id,
      status: 'aguardando_envio',
      createdAt: new Date().toISOString(), attempts: 0,
    })
    setAmount(''); setReceipt(null); setResult(null)
    setMessage('Despesa salva como aguardando envio.')
    void sync.flush()
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Registrar despesa</Text>
      <Text style={styles.helper}>Sem internet, os dados e a foto permanecem neste aparelho até a sincronização.</Text>
      <Text style={styles.label}>Viagem aberta</Text>
      <View style={styles.choices}>{trips.map((trip) => <Pressable key={trip.id} onPress={() => setTripId(trip.id)} style={[styles.choice, tripId === trip.id && styles.selected]}><Text>{trip.origin_city}</Text></Pressable>)}</View>
      <Text style={styles.label}>Categoria</Text>
      <View style={styles.choices}>{categories.map((category) => <Pressable key={category.id} onPress={() => setCategoryId(category.id)} style={[styles.choice, categoryId === category.id && styles.selected]}><Text>{category.name}</Text></Pressable>)}</View>
      <Text style={styles.label}>Valor</Text>
      <TextInput accessibilityLabel="Valor da despesa" keyboardType="number-pad" value={brlLabel(amount)} onChangeText={(text) => setAmount(brlFromDigits(text))} style={styles.input} />
      <Text style={styles.label}>Data</Text>
      <TextInput accessibilityLabel="Data da despesa" value={expenseDate} onChangeText={setExpenseDate} placeholder="AAAA-MM-DD" style={styles.input} />
      <Pressable onPress={photograph} style={styles.secondaryButton}><Text style={styles.secondaryText}>{receipt ? 'Nota guardada no aparelho' : 'Fotografar nota'}</Text></Pressable>
      <Pressable onPress={enqueue} style={styles.button}><Text style={styles.buttonText}>Salvar despesa</Text></Pressable>
      {message ? <Text accessibilityLiveRegion="polite" style={styles.helper}>{message}</Text> : null}
      {pending.length ? <Text style={styles.pending}>{pending.length} despesa(s) aguardando envio</Text> : null}
      {result ? <View style={styles.result}><Text style={styles.resultTitle}>{result.policy_status}</Text>{result.policy_reasons.map((reason) => <Text key={reason}>• {reason}</Text>)}{result.policy_reasons.some((reason) => reason.includes('comprovante obrigatório')) ? <Text style={styles.warning}>Nota fiscal obrigatória para {selectedCategory?.name ?? 'esta categoria'}.</Text> : null}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 20, gap: 10, borderRadius: 20, backgroundColor: '#fff' },
  title: { color: theme.colors.ink, fontSize: 20, fontWeight: '700' },
  helper: { color: theme.colors.secondary, lineHeight: 19 },
  label: { color: theme.colors.ink, fontWeight: '600', marginTop: 4 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choice: { padding: 9, borderWidth: 1, borderColor: '#cbd1ff', borderRadius: 8 },
  selected: { backgroundColor: '#dfe3ff', borderColor: theme.colors.primary },
  input: { borderWidth: 1, borderColor: '#cbd1df', borderRadius: 8, padding: 11 },
  button: { alignItems: 'center', padding: 13, borderRadius: 9, backgroundColor: theme.colors.primary },
  buttonText: { color: '#fff', fontWeight: '700' },
  secondaryButton: { alignItems: 'center', padding: 12, borderRadius: 9, borderWidth: 1, borderColor: theme.colors.primary },
  secondaryText: { color: theme.colors.primary, fontWeight: '700' },
  pending: { color: '#8a4b08', fontWeight: '700' },
  result: { gap: 6, padding: 13, borderRadius: 10, backgroundColor: '#f0f7f3' },
  resultTitle: { textTransform: 'capitalize', fontWeight: '800', color: '#16734a' },
  warning: { color: '#b42318', fontWeight: '700' },
})
