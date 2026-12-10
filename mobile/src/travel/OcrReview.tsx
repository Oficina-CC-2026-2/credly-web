import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native'
import { theme } from '../theme'
import type { ExpenseCategory, ExpenseService } from './expense-service'
import type { CorrectedExpense, ExpenseOcr, OcrService } from './ocr-service'
import { isProcessing, receiptStatus, RECEIPT_STATUS_COPY, type ReceiptStatus } from './receipt-status'
import type { TripSummary } from './trip-service'
import { Button, Page, message, styles } from './ui'
import { DateField } from './DateField'
import { decimalFromDigits, formatBrlDigits, localToday, validIsoDate } from './expense-validation'

const BADGE_STYLES: Record<ReceiptStatus, [object, object]> = {
  'sem-nota': [styles.badgeNeutral, styles.badgeNeutralText],
  processando: [styles.badgeInfo, styles.badgeInfoText],
  validado: [styles.badgeSuccess, styles.badgeSuccessText],
  revisar: [styles.badgeWarning, styles.badgeWarningText],
  'revisao-aprovador': [styles.badgeInfo, styles.badgeInfoText],
  falhou: [styles.badgeError, styles.badgeErrorText],
  lida: [styles.badgeNeutral, styles.badgeNeutralText],
}

export function ReceiptStatusBadge({ status }: { status: ReceiptStatus }) {
  const [box, text] = BADGE_STYLES[status]
  const { label } = RECEIPT_STATUS_COPY[status]
  return (
    <View accessible accessibilityLabel={`Status da nota: ${label}`} style={[styles.badge, box]}>
      <Text style={[styles.badgeText, text]}>{label}</Text>
    </View>
  )
}

export const DEFAULT_OCR_POLL_INTERVAL_MS = 3000
export const DEFAULT_OCR_POLL_MAX_ATTEMPTS = 20

/**
 * Acompanha a leitura da nota enquanto ela está em processamento.
 * Para sozinho quando o servidor publica uma decisão ou após o limite de tentativas;
 * o colaborador ainda pode atualizar manualmente com `refresh`.
 */
export function useOcrStatusPolling({ expenseId, initial, ocr, intervalMs, maxAttempts }: {
  expenseId: string
  initial: ReceiptStatus
  ocr: OcrService
  intervalMs: number
  maxAttempts: number
}) {
  const [status, setStatus] = useState<ReceiptStatus>(initial)
  const [gaveUp, setGaveUp] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const attempts = useRef(0)
  const [cycle, setCycle] = useState(0)

  useEffect(() => {
    if (!isProcessing(status)) return
    if (attempts.current >= maxAttempts) {
      setGaveUp(true)
      return
    }
    let active = true
    const timer = setTimeout(() => {
      attempts.current += 1
      ocr.get(expenseId)
        .then((result) => {
          if (!active) return
          setError('')
          setStatus(receiptStatus(result))
        })
        .catch(() => { /* Falhas transitórias contam como tentativa; o próximo ciclo tenta de novo. */ })
        .finally(() => { if (active) setCycle((value) => value + 1) })
    }, intervalMs)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [status, cycle, expenseId, ocr, intervalMs, maxAttempts])

  async function refresh() {
    setRefreshing(true)
    setError('')
    try {
      const result = await ocr.get(expenseId)
      attempts.current = 0
      setGaveUp(false)
      setStatus(receiptStatus(result))
    } catch (reason) {
      setError(message(reason))
    } finally {
      setRefreshing(false)
    }
  }

  return { status, gaveUp, refreshing, error, refresh }
}

function digitsFromAmount(value: string | null | undefined) {
  if (!value) return ''
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return ''
  return String(Math.round(parsed * 100))
}

function formatBrl(value: string | null) {
  if (value === null) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : null
}

type FormValues = { amountDigits: string; categoryId: string; expenseDate: string }

function valuesFromSuggestion(data: ExpenseOcr, categories: ExpenseCategory[]): FormValues {
  const suggestedCategory = data.extraction?.categoryId
  const categoryIsActive = Boolean(suggestedCategory && categories.some((category) => category.id === suggestedCategory))
  return {
    amountDigits: digitsFromAmount(data.extraction?.amount) || digitsFromAmount(data.amount),
    categoryId: categoryIsActive ? suggestedCategory as string : data.categoryId,
    expenseDate: data.extraction?.expenseDate ?? data.expenseDate,
  }
}

function valuesFromCurrent(data: ExpenseOcr): FormValues {
  return { amountDigits: digitsFromAmount(data.amount), categoryId: data.categoryId, expenseDate: data.expenseDate }
}

function SuggestionLine({ label, read, typed }: { label: string; read: string | null; typed: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.body, { flexShrink: 1, textAlign: 'right' }]}>
        Nota: {read ?? 'não identificado'} • Digitado: {typed}
      </Text>
    </View>
  )
}

/**
 * Tela de confirmação/edição da despesa em `revisar` (S5-05 sobre S5-03/S5-04).
 * Mostra o que o OCR leu ao lado do que o colaborador digitou e envia os valores
 * finais para `PATCH /expenses/{id}/ocr`. Os campos chegam preenchidos com a
 * leitura da nota, mas nada é salvo sem a confirmação explícita.
 */
export function OcrReviewScreen({ expenseId, trip, ocr, expenses, onBack, onDone }: {
  expenseId: string
  trip: TripSummary
  ocr: OcrService
  expenses: ExpenseService
  onBack(): void
  onDone(): void
}) {
  const [data, setData] = useState<ExpenseOcr | null>(null)
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [form, setForm] = useState<FormValues>({ amountDigits: '', categoryId: '', expenseDate: '' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<CorrectedExpense | null>(null)

  const [attempt, setAttempt] = useState(0)

  function reload() {
    setLoading(true)
    setError('')
    setAttempt((value) => value + 1)
  }

  // O estado inicial já é "carregando"; o efeito só altera estado quando a resposta chega.
  useEffect(() => {
    let active = true
    Promise.all([ocr.get(expenseId), expenses.listCategories()])
      .then(([result, items]) => {
        if (!active) return
        setData(result)
        setCategories(items)
        setForm(valuesFromSuggestion(result, items))
      })
      .catch((reason: unknown) => { if (active) setError(message(reason)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [expenseId, ocr, expenses, attempt])

  const categoryName = (id: string | null | undefined) =>
    categories.find((category) => category.id === id)?.name ?? (id ? 'Categoria indisponível' : null)

  async function confirm() {
    if (saving || !data) return
    const amount = decimalFromDigits(form.amountDigits)
    if (!form.categoryId) { setError('Selecione a categoria da despesa.'); return }
    if (amount === null) { setError('Informe um valor maior que zero.'); return }
    if (!validIsoDate(form.expenseDate)) { setError('Selecione uma data válida.'); return }
    if (form.expenseDate > localToday()) { setError('A data da despesa não pode ser futura.'); return }
    if (form.expenseDate < trip.start_date) {
      setError(`A data não pode ser anterior ao início da viagem (${trip.start_date}).`)
      return
    }
    setSaving(true)
    setError('')
    try {
      setSaved(await ocr.correct(expenseId, {
        amount,
        categoryId: form.categoryId,
        expenseDate: form.expenseDate,
      }))
    } catch (reason) {
      setError(message(reason))
    } finally {
      setSaving(false)
    }
  }

  if (saved) {
    // A correção do colaborador não valida a despesa: ela vai para o aprovador.
    const savedStatus = receiptStatus({ status: saved.status, ocrStatus: 'concluido' })
    const awaitingApprover = savedStatus === 'revisao-aprovador'
    return (
      <Page title={awaitingApprover ? 'Correção enviada' : 'Dados confirmados'} subtitle={`Viagem: ${trip.origin_city}`}>
        <View style={styles.card}>
          <ReceiptStatusBadge status={savedStatus} />
          <Text accessibilityLiveRegion="polite" style={styles.success}>
            {awaitingApprover
              ? 'A despesa foi corrigida e enviada para a conferência do aprovador. Ela só fica validada depois que ele decidir.'
              : 'A despesa foi corrigida e marcada como validada.'}
          </Text>
          <Text style={styles.body}>
            Valor: {formatBrl(saved.amount)} • {categoryName(saved.categoryId)} • {saved.expenseDate}
          </Text>
          {saved.policyStatus === null ? (
            <Text style={styles.body}>Como os dados mudaram, a política da empresa será reavaliada para esta despesa.</Text>
          ) : null}
        </View>
        <Button label="Voltar para a viagem" onPress={onDone} />
      </Page>
    )
  }

  const status = data ? receiptStatus(data) : null
  const canEdit = status === 'revisar'
  const confidence = data?.extraction?.confidence

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page title="Conferir nota fiscal" subtitle={`Viagem: ${trip.origin_city}`} onBack={onBack}>
        {loading ? <ActivityIndicator accessibilityLabel="Carregando leitura da nota" color={theme.colors.primary} /> : null}

        {data && status ? (
          <View style={styles.card}>
            <ReceiptStatusBadge status={status} />
            <Text style={styles.body}>{RECEIPT_STATUS_COPY[status].description}</Text>
            {data.extraction ? (
              <View style={styles.suggestion}>
                <Text style={styles.cardTitle}>O que lemos na nota</Text>
                <SuggestionLine label="Valor" read={formatBrl(data.extraction.amount)} typed={formatBrl(data.amount) ?? data.amount} />
                <SuggestionLine label="Categoria" read={categoryName(data.extraction.categoryId)} typed={categoryName(data.categoryId) ?? '—'} />
                <SuggestionLine label="Data" read={data.extraction.expenseDate} typed={data.expenseDate} />
                {confidence !== null && confidence !== undefined ? (
                  <Text style={styles.body}>Confiança da leitura: {Math.round(confidence * 100)}%</Text>
                ) : null}
              </View>
            ) : (
              <Text style={styles.body}>A leitura da nota não trouxe sugestões. Confirme os dados que você digitou.</Text>
            )}
          </View>
        ) : null}

        {data && canEdit ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Dados finais da despesa</Text>
            <Text style={styles.label}>Categoria</Text>
            {categories.map((category) => (
              <Pressable
                key={category.id}
                accessibilityRole="radio"
                accessibilityLabel={category.name}
                accessibilityState={{ checked: form.categoryId === category.id }}
                onPress={() => setForm((current) => ({ ...current, categoryId: category.id }))}
                style={[styles.category, form.categoryId === category.id && styles.categorySelected]}
              >
                <Text style={styles.body}>{category.name}</Text>
              </Pressable>
            ))}
            <Text style={styles.label}>Valor em BRL</Text>
            <TextInput
              accessibilityLabel="Valor confirmado"
              keyboardType="number-pad"
              editable={!saving}
              onChangeText={(value) => setForm((current) => ({ ...current, amountDigits: value.replace(/\D/g, '').slice(0, 12) }))}
              style={styles.input}
              value={formatBrlDigits(form.amountDigits)}
            />
            <Text style={styles.label}>Data da despesa</Text>
            <DateField
              label="Data confirmada"
              value={form.expenseDate}
              onChange={(value) => setForm((current) => ({ ...current, expenseDate: value }))}
              disabled={saving}
              maximumDate={localToday()}
            />
            <Button
              label={saving ? 'Confirmando...' : 'Confirmar dados'}
              onPress={() => void confirm()}
              disabled={saving || categories.length === 0}
            />
            <Button label="Usar o que eu digitei" onPress={() => setForm(valuesFromCurrent(data))} disabled={saving} secondary />
          </View>
        ) : null}

        {data && !canEdit ? (
          <View style={styles.notice}>
            <Text style={styles.body}>Esta despesa não está em revisão, então não há correção pendente.</Text>
            <Button label="Voltar para a viagem" onPress={onBack} secondary />
          </View>
        ) : null}

        {error ? (
          <View style={styles.notice}>
            <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>
            {!data ? <Button label="Tentar carregar novamente" onPress={reload} secondary /> : null}
          </View>
        ) : null}
      </Page>
    </KeyboardAvoidingView>
  )
}
