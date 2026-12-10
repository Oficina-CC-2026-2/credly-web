import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Button } from '../../components/auth/Button'
import { ApiError } from '../auth/services/auth-errors'
import { useAuth } from '../auth/use-auth'
import { PaymentStatusBadge } from '../payments/components/PaymentStatusBadge'
import { paymentService, type PaymentService } from '../payments/payment-service'
import type { TripPayment } from '../payments/types'
import { AppPageLayout } from '../sprint3/components/AppPageLayout'
import { RiskSignals } from './components/RiskSignals'
import { errorMessage, formatCurrency, formatDate, formatInstant, isExpenseDecided, tripStatusLabels } from './format'
import { expenseRiskBadge, expenseStatusText, isPendingExpensesConflict, policyConformeLabel, tripRiskSummary } from './risk'
import { approvalService } from './services/approval-service'
import { TripDecisionInfo } from '../trips/components/TripDecisionInfo'
import {
  expenseRiskFromDto,
  tripFromDto,
  tripRiskFromDto,
  type ExpenseCorrection,
  type OcrResultDto,
  type ReviewExpenseDto,
  type Trip,
  type TripReviewDto,
} from './types'
import './approvals.css'

// Âncoras da página: o quadro Kanban liga a `/app/admin/aprovacoes/:id#despesas-pendentes`.
const PENDING_ANCHOR = 'despesas-pendentes'
const expenseAnchor = (id: string) => `despesa-${id}`

function Receipt({ objectKey }: { objectKey: string }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    approvalService.readReceiptUrl(objectKey).then((value) => { if (active) setUrl(value) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [objectKey, attempt])
  if (error) return <div className="approval-receipt-error"><p>Não foi possível abrir a nota.</p><button className="approval-text-button" onClick={() => { setError(false); setUrl(''); setAttempt((value) => value + 1) }}>Renovar acesso ao comprovante</button></div>
  if (!url) return <p role="status">Carregando comprovante…</p>
  return <a className="approval-receipt" href={url} target="_blank" rel="noreferrer">
    {/\.pdf$/i.test(objectKey) ? <span className="approval-pdf">PDF</span> : <img src={url} alt="Nota fiscal da despesa" loading="lazy" onError={() => setError(true)} />}
    <span>Abrir comprovante <span className="sr-only">em nova aba</span><span aria-hidden="true">↗</span></span>
  </a>
}

function OcrFields({ expense, category }: { expense: ReviewExpenseDto; category(id: string): string }) {
  const [result, setResult] = useState<OcrResultDto | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function load() {
    setBusy(true); setError('')
    try { setResult(await approvalService.getExpenseOcr(expense.id)) }
    catch (reason) { setError(errorMessage(reason)) }
    finally { setBusy(false) }
  }
  return <div className="approval-ocr">
    <p>Leitura da nota: <strong>{({ pendente: 'Pendente', processando: 'Processando', concluido: 'Concluída', falhou: 'Falhou', erro: 'Erro' } as Record<string, string>)[expense.ocr_status ?? ''] ?? 'Não disponível'}</strong></p>
    <Button variant="secondary" onClick={() => void load()} loading={busy}>Consultar dados extraídos</Button>
    {error && <p role="alert" className="approval-error">{error}</p>}
    {result && (result.extraction ? <dl className="approval-facts">
      <div><dt>Valor extraído</dt><dd>{result.extraction.amount ? formatCurrency(result.extraction.amount) : 'Não identificado'}</dd></div>
      <div><dt>Data extraída</dt><dd>{result.extraction.expense_date ? formatDate(result.extraction.expense_date) : 'Não identificada'}</dd></div>
      <div><dt>Categoria sugerida</dt><dd>{result.extraction.category_id ? category(result.extraction.category_id) : 'Não identificada'}</dd></div>
      <div><dt>Confiança</dt><dd>{result.extraction.confidence !== null && Number.isFinite(Number(result.extraction.confidence)) ? `${Math.round(Number(result.extraction.confidence) * 100)}%` : 'Não informada'}</dd></div>
    </dl> : <p role="status">A leitura ainda não retornou dados extraídos.</p>)}
  </div>
}

type PaymentLookup = Pick<PaymentService, 'getTripPayment'>

// Situação do pagamento da viagem aprovada (GET /payments/trips/{id}). O gestor é admin, então a
// API deixa ler; 404/409/rede não quebram a tela: viram um aviso discreto.
function TripPaymentSection({ tripId, payments }: { tripId: string; payments: PaymentLookup }) {
  const [state, setState] = useState<{ tripId: string; payment: TripPayment | null } | null>(null)
  useEffect(() => {
    let active = true
    Promise.resolve()
      .then(() => payments.getTripPayment(tripId))
      .then((payment) => { if (active) setState({ tripId, payment }) })
      .catch(() => { if (active) setState({ tripId, payment: null }) })
    return () => { active = false }
  }, [payments, tripId])

  const current = state?.tripId === tripId ? state : null
  const payment = current?.payment ?? null
  return <section className="approval-risk-payment" aria-labelledby="approval-payment-title" aria-busy={!current}>
    <h2 id="approval-payment-title">Pagamento</h2>
    {!current ? <p className="approval-risk-payment__note" role="status">Carregando situação do pagamento…</p>
      : !payment ? <p className="approval-risk-payment__note">Situação de pagamento indisponível</p>
        : <>
          <p><PaymentStatusBadge status={payment.paymentStatus} /></p>
          <dl className="approval-facts">
            {payment.paymentStatus === 'pendente' && <div><dt>Situação</dt><dd>Ainda não entrou em um lote de pagamento.</dd></div>}
            {payment.paymentStatus === 'em_lote' && <div><dt>Situação</dt><dd>Em um lote aguardando o pagamento.</dd></div>}
            {payment.batchId && <div><dt>Lote</dt><dd className="approval-risk-payment__id">{payment.batchId}</dd></div>}
            {payment.paymentReference && <div><dt>Referência do pagamento</dt><dd>{payment.paymentReference}</dd></div>}
            {payment.paidAt && <div><dt>Pago em</dt><dd>{formatInstant(payment.paidAt)}</dd></div>}
            {payment.paidByName && <div><dt>Pago por</dt><dd>{payment.paidByName}</dd></div>}
            {payment.paymentStatus === 'falhou' && <div><dt>Motivo da falha</dt><dd>{payment.failureReason ?? 'Motivo não informado'}</dd></div>}
          </dl>
        </>}
  </section>
}

type DecisionReview = {
  // Última correção feita pelo colaborador (antes e depois), quando existe.
  correction: ExpenseCorrection | null
  alertCount: number
}
type Decision = { kind: 'trips' | 'expenses'; id: string; action: 'approve' | 'reject'; label: string; review?: DecisionReview }
type DecisionOutcome = { status: string; trip?: Trip }

async function decide({ kind, id, action }: Decision, reason: string): Promise<DecisionOutcome> {
  if (kind === 'expenses') return approvalService.decideExpense(id, action, reason)
  const trip = action === 'approve' ? await approvalService.approveTrip(id) : await approvalService.rejectTrip(id, reason)
  return { status: trip.status, trip }
}

// A despesa espera uma decisão do gestor por correção do colaborador ou por alerta de risco.
function isPendingExpense(expense: ReviewExpenseDto) {
  if (isExpenseDecided(expense.status)) return false
  return Boolean(expense.antifraud?.requires_approver_review) || expense.status === 'revisao_aprovador'
}

function pendingReason(expense: ReviewExpenseDto) {
  const risk = expenseRiskFromDto(expense.antifraud)
  const parts: string[] = []
  if (expense.status === 'revisao_aprovador' || (risk?.corrections.length ?? 0) > 0) parts.push('Correção do colaborador')
  const alerts = risk?.alerts.length ?? 0
  if (alerts > 0) parts.push(`${alerts} ${alerts === 1 ? 'alerta de risco' : 'alertas de risco'}`)
  return parts.length ? parts.join(' · ') : 'Aguardando sua decisão'
}

function focusById(id: string) {
  const element = document.getElementById(id)
  if (!element) return false
  element.focus()
  return true
}

function CorrectionDiff({ correction }: { correction: ExpenseCorrection }) {
  const { before, after } = correction
  const rows = [
    { label: 'Valor', before: formatCurrency(before.amount), after: formatCurrency(after.amount), changed: Number(before.amount) !== Number(after.amount) },
    { label: 'Categoria', before: before.categoryName ?? 'Sem categoria', after: after.categoryName ?? 'Sem categoria', changed: (before.categoryName ?? '') !== (after.categoryName ?? '') },
    { label: 'Data', before: formatDate(before.date), after: formatDate(after.date), changed: before.date !== after.date },
  ]
  return <dl className="approval-risk-diff" aria-label="Valores antes e depois da correção">
    {rows.map((row) => <div key={row.label}>
      <dt>{row.label}</dt>
      <dd>{row.changed
        ? <>{row.before} <span aria-hidden="true">→</span><span className="sr-only"> alterado para </span> <strong>{row.after}</strong></>
        : <>{row.after} <span className="approval-risk-diff__same">(sem alteração)</span></>}</dd>
    </div>)}
  </dl>
}

export function ApprovalDetail({ payments = paymentService }: { payments?: PaymentLookup } = {}) {
  const { tripId = '' } = useParams()
  const { hash } = useLocation()
  const { user } = useAuth()
  const [detail, setDetail] = useState<TripReviewDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reloadWarning, setReloadWarning] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [decision, setDecision] = useState<Decision | null>(null)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [decisionError, setDecisionError] = useState('')
  // A API recusou aprovar a viagem por despesa sem decisão (409): a tela mostra as pendentes.
  const [conflict, setConflict] = useState(false)
  const [conflictFocus, setConflictFocus] = useState(0)
  const decisionRef = useRef<HTMLElement>(null)
  const decisionTrigger = useRef<HTMLButtonElement | null>(null)
  const successRef = useRef<HTMLParagraphElement>(null)
  const pendingRef = useRef<HTMLElement>(null)
  const requestRef = useRef(0)
  const handledHash = useRef('')

  useEffect(() => {
    let active = true
    const requestId = ++requestRef.current
    approvalService.getTripReview(tripId).then((value) => { if (active && requestId === requestRef.current) setDetail(value) })
      .catch((value: unknown) => { if (active) setError(errorMessage(value)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [tripId, attempt])

  // Recarrega a viagem sem esconder a tela (o foco e a mensagem de sucesso ficam onde estão).
  const refresh = useCallback(async () => {
    const requestId = ++requestRef.current
    try {
      const value = await approvalService.getTripReview(tripId)
      if (requestId === requestRef.current) setDetail(value)
      return true
    } catch {
      return false
    }
  }, [tripId])

  // Vindo do quadro com `#despesas-pendentes` (ou `#despesa-<id>`), leva o foco à despesa.
  useEffect(() => {
    if (!detail || !hash) return
    const key = `${tripId}${hash}`
    if (handledHash.current === key) return
    handledHash.current = key
    const target = hash.slice(1)
    if (target === PENDING_ANCHOR) {
      const first = detail.expenses.find(isPendingExpense)
      focusById(first ? expenseAnchor(first.id) : PENDING_ANCHOR)
    } else focusById(target)
  }, [detail, hash, tripId])

  useEffect(() => { if (conflictFocus > 0) pendingRef.current?.focus() }, [conflictFocus])

  function startDecision(next: Decision, trigger: HTMLButtonElement) {
    decisionTrigger.current = trigger
    setDecision(next); setReason(''); setDecisionError(''); setSuccess(''); setReloadWarning(''); setConflict(false)
  }
  useEffect(() => {
    if (decision) decisionRef.current?.focus()
    else if (success) successRef.current?.focus()
    else decisionTrigger.current?.focus()
  }, [decision, success])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!decision || saving) return
    if (decision.action === 'reject' && !reason.trim()) { setDecisionError('Informe o motivo da rejeição.'); return }
    setSaving(true); setDecisionError('')
    try {
      const outcome = await decide(decision, reason)
      setDecision(null)
      setConflict(false)
      setSuccess('Decisão registrada com sucesso.')
      if (decision.kind === 'trips') {
        const { trip } = outcome
        setDetail((current) => current ? {
          ...current,
          status: outcome.status as TripReviewDto['status'],
          ...(decision.action === 'reject' ? { rejection_reason: trip?.rejectionReason ?? reason.trim() } : {}),
          ...(trip?.decidedAt ? { decided_at: trip.decidedAt } : {}),
          ...(trip?.decidedBy ? { decided_by: trip.decidedBy } : {}),
        } : current)
      } else if (!await refresh()) {
        // A decisão foi gravada; só o resumo de risco e a liberação da viagem ficaram sem atualizar.
        setReloadWarning('Não foi possível atualizar a viagem. Recarregue a página para ver o resumo de risco e liberar a aprovação.')
      }
    } catch (value) {
      if (decision.kind === 'trips' && decision.action === 'approve' && value instanceof ApiError && isPendingExpensesConflict(value)) {
        // Não é erro genérico: faltam decisões nas despesas. Fecha o diálogo e mostra as pendentes.
        setDecision(null)
        setConflict(true)
        await refresh()
        setConflictFocus((current) => current + 1)
      } else {
        setDecisionError(errorMessage(value))
        // Outro gestor pode ter decidido a despesa ou a viagem antes: traz o estado atual.
        if (value instanceof ApiError && value.status === 409) void refresh()
      }
    }
    finally { setSaving(false) }
  }

  function closeDecision() { if (!saving) setDecision(null) }

  const canDecide = detail?.status === 'aguardando_aprovacao' && detail.user_id !== user?.id
  const category = (id: string) => detail?.totals_by_category.find((item) => item.category_id === id)?.category_name ?? 'Categoria não disponível'
  const pending = detail?.expenses.filter(isPendingExpense) ?? []
  const tripRisk = tripRiskFromDto(detail?.antifraud)
  const requiresReview = pending.length > 0 || Boolean(detail?.antifraud?.requires_approver_review)
  const pendingCount = pending.length || detail?.antifraud?.expenses_to_review || 0
  const hasRejectedExpense = detail?.expenses.some((expense) => expense.status === 'rejeitada') ?? false
  const approveBlocked = requiresReview || hasRejectedExpense
  const showPendingBlock = requiresReview || conflict

  function goToPending(event: MouseEvent<HTMLAnchorElement>, targetId: string) {
    event.preventDefault()
    focusById(targetId)
  }

  function decisionActions(kind: Decision['kind'], id: string, label: string, review?: DecisionReview, approveBlockedBy?: string) {
    const noun = kind === 'trips' ? 'viagem' : 'despesa'
    return <div className="approval-actions">
      <Button variant="secondary" disabled={saving} onClick={(event) => startDecision({ kind, id, action: 'reject', label, review }, event.currentTarget)}>Rejeitar {noun}</Button>
      <Button disabled={saving || Boolean(approveBlockedBy)} aria-describedby={approveBlockedBy} onClick={(event) => startDecision({ kind, id, action: 'approve', label, review }, event.currentTarget)}>Aprovar {noun}</Button>
    </div>
  }

  function expenseDecision(expense: ReviewExpenseDto) {
    const risk = expenseRiskFromDto(expense.antifraud)
    const amount = formatCurrency(expense.amount)
    const correction = risk?.corrections.at(-1) ?? null
    const reviewing = expense.status === 'revisao_aprovador' || correction !== null
    const alertCount = risk?.alerts.length ?? 0
    return decisionActions(
      'expenses',
      expense.id,
      reviewing ? `a correção do colaborador na despesa de ${amount}` : `a despesa de ${amount}`,
      reviewing || alertCount > 0 ? { correction, alertCount } : undefined,
    )
  }

  return <AppPageLayout eyebrow="Revisão de viagem" title={detail?.origin_city ?? 'Detalhe da viagem'} description="Confira cada despesa, o comprovante, a avaliação da política e os sinais de risco antes de decidir."
    actions={<Link className="approval-open" to="/app/admin/aprovacoes">← Voltar às aprovações</Link>}>
    {loading ? <p role="status">Carregando viagem…</p> : error ? <div role="alert" className="approval-error"><p>{error}</p><Button onClick={() => { setError(''); setLoading(true); setAttempt((value) => value + 1) }}>Tentar novamente</Button></div> : detail && <>
      {success && <p role="status" className="approval-success" ref={successRef} tabIndex={-1}>{success}</p>}
      {reloadWarning && <p role="status" className="approval-note">{reloadWarning}</p>}
      <section className="approval-summary" aria-label="Resumo da viagem">
        <div><span className={`approval-badge approval-badge--${detail.status}`}>{tripStatusLabels[detail.status] ?? detail.status}</span><p>{formatDate(detail.start_date)} — {detail.end_date ? formatDate(detail.end_date) : 'Em andamento'}</p></div>
        <div><span>Total solicitado</span><strong>{formatCurrency(detail.total)}</strong><span>{detail.expenses.length} despesas</span></div>
        {canDecide && decisionActions('trips', detail.id, 'a viagem inteira', undefined, approveBlocked ? 'approval-trip-blocked' : undefined)}
        {canDecide && approveBlocked && <div id="approval-trip-blocked" className="approval-pending-help">
          {requiresReview && <p>Para aprovar a viagem, decida antes {pendingCount === 1 ? 'a despesa pendente' : pendingCount > 1 ? `as ${pendingCount} despesas pendentes` : 'as despesas pendentes'}. <a href={`#${PENDING_ANCHOR}`} onClick={(event) => goToPending(event, PENDING_ANCHOR)}>Ver despesas pendentes</a></p>}
          {hasRejectedExpense && <p>Há despesa rejeitada, então a viagem não pode ser aprovada. Rejeite a viagem para o colaborador corrigir e enviar de novo.</p>}
          <p>Rejeitar a viagem continua disponível.</p>
        </div>}
      </section>
      {showPendingBlock && <section id={PENDING_ANCHOR} ref={pendingRef} tabIndex={-1} className="approval-pending-block" aria-labelledby="approval-pending-title">
        <h2 id="approval-pending-title">{pendingCount > 0
          ? `${pendingCount} ${pendingCount === 1 ? 'despesa aguarda' : 'despesas aguardam'} sua decisão antes de você poder aprovar a viagem`
          : 'Não há mais despesas aguardando sua decisão'}</h2>
        {conflict && pendingCount > 0 && <p role="alert" className="approval-pending-conflict">A API recusou porque há despesas com correção ou alerta sem decisão. Decida cada uma abaixo.</p>}
        {conflict && pendingCount === 0 && <p role="alert" className="approval-pending-conflict">A viagem foi atualizada e todas as despesas já têm decisão. Tente aprovar a viagem de novo.</p>}
        {tripRiskSummary(tripRisk) && <p className="approval-pending-summary">{tripRiskSummary(tripRisk)}</p>}
        {pending.length > 0 && <ul className="approval-pending-list" aria-label="Despesas aguardando decisão">
          {pending.map((expense) => {
            const position = detail.expenses.indexOf(expense) + 1
            return <li key={expense.id}>
              <a href={`#${expenseAnchor(expense.id)}`} onClick={(event) => goToPending(event, expenseAnchor(expense.id))}>{position}. {category(expense.category_id)} · {formatCurrency(expense.amount)}</a>
              <span>{pendingReason(expense)}</span>
            </li>
          })}
        </ul>}
        {pendingCount > 0 && <p className="approval-pending-note">Aprove ou rejeite cada despesa. Depois disso você poderá aprovar a viagem; rejeitá-la continua disponível.</p>}
      </section>}
      {detail.status === 'aprovada' && <TripPaymentSection tripId={detail.id} payments={payments} />}
      <TripDecisionInfo
        trip={tripFromDto(detail)}
        onReopened={(reopened) => setDetail((current) => current ? { ...current, status: reopened.status, rejection_reason: reopened.rejectionReason ?? null, decided_at: null, decided_by: null } : current)}
      />
      {detail.user_id === user?.id && <p className="approval-note">Você pode consultar esta viagem, mas não pode aprovar ou rejeitar sua própria solicitação.</p>}
      {detail.status === 'encerrada' && <p className="approval-note">Esta viagem está encerrada, mas ainda não está aguardando aprovação.</p>}
      {decision && <section className="approval-decision" ref={decisionRef} tabIndex={-1} aria-labelledby="decision-title"
        onKeyDown={(event) => { if (event.key === 'Escape' && !(event.target instanceof HTMLTextAreaElement && reason)) closeDecision() }}>
        <h2 id="decision-title">{decision.action === 'approve' ? 'Aprovar' : 'Rejeitar'} {decision.label}?</h2>
        <p>Confira os dados antes de confirmar. A decisão será registrada no histórico.</p>
        {decision.action === 'approve' && decision.review && (decision.review.correction
          ? <div className="approval-risk-confirm">
            <p>Você está aprovando a correção que o colaborador fez nesta despesa.</p>
            <CorrectionDiff correction={decision.review.correction} />
          </div>
          : <p className="approval-risk-confirm">Esta despesa tem {decision.review.alertCount} {decision.review.alertCount === 1 ? 'alerta de risco' : 'alertas de risco'}. Confira os sinais na despesa antes de aprovar.</p>)}
        <form onSubmit={(event) => void submit(event)}>
          {decision.action === 'reject' && <div><label htmlFor="rejection-reason">Motivo da rejeição</label><textarea id="rejection-reason" value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={500} disabled={saving} aria-describedby="reason-help" /><p id="reason-help">Obrigatório · até 500 caracteres.</p></div>}
          {decisionError && <p role="alert" className="approval-error">{decisionError}</p>}
          <div className="approval-actions"><Button type="button" variant="secondary" onClick={closeDecision} disabled={saving}>Cancelar decisão</Button><Button type="submit" loading={saving}>Confirmar {decision.action === 'approve' ? 'aprovação' : 'rejeição'}</Button></div>
        </form>
      </section>}
      <div className="approval-category-summary">{detail.totals_by_category.map((item) => <div key={item.category_id}><span>{item.category_name}</span><strong>{formatCurrency(item.total)}</strong></div>)}</div>
      <section aria-labelledby="expenses-title"><h2 id="expenses-title">Despesas e comprovantes</h2>
        {!detail.expenses.length && <p className="approval-empty">Nenhuma despesa registrada nesta viagem.</p>}
        {detail.expenses.map((expense, index) => {
          const risk = expenseRiskFromDto(expense.antifraud)
          const riskBadge = expenseRiskBadge(risk)
          const policy = expense.policy_status ?? 'pending'
          const policyText = policy === 'conforme' ? policyConformeLabel(risk, 'Conforme a política') : ({ alerta: 'Alerta de política', violacao: 'Violação de política', pending: 'Política não avaliada' })[policy]
          // "Conforme" com risco aparece em alerta, nunca em verde: a cor não pode dizer que está limpa.
          const policyClass = policy === 'conforme' && riskBadge ? 'alerta' : policy
          return <article
            className={`approval-expense approval-pending-target${isPendingExpense(expense) ? ' approval-pending-expense' : ''}`}
            key={expense.id} id={expenseAnchor(expense.id)} tabIndex={-1} aria-labelledby={`${expenseAnchor(expense.id)}-title`}>
            <div className="approval-proof">{expense.receipt ? <Receipt objectKey={expense.receipt.object_key} /> : <p className="approval-no-receipt">Sem comprovante anexado</p>}</div>
            <div className="approval-expense-data">
              <div className="approval-expense-heading"><h3 id={`${expenseAnchor(expense.id)}-title`}>{index + 1}. {category(expense.category_id)}</h3><strong>{formatCurrency(expense.amount)}</strong></div>
              <p>{formatDate(expense.expense_date)} · {expenseStatusText(expense.status, risk)}</p>
              {riskBadge && <span className="approval-badge approval-badge--violacao approval-risk-flag" data-testid="expense-risk-flag">{riskBadge}</span>}
              <span className={`approval-badge approval-badge--${policyClass}`}>{policyText}</span>
              {expense.policy_reasons.length > 0 && <ul className="approval-reasons">{expense.policy_reasons.map((item, i) => <li key={i}>{item}</li>)}</ul>}
              <RiskSignals risk={risk} label={`despesa ${index + 1}, ${category(expense.category_id)}`} />
              {expense.receipt && <OcrFields expense={expense} category={category} />}
              {canDecide && !isExpenseDecided(expense.status) && expenseDecision(expense)}
            </div>
          </article>
        })}
      </section>
    </>}
  </AppPageLayout>
}
