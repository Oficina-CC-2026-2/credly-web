import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button } from '../../components/auth/Button'
import { useAuth } from '../auth/use-auth'
import { AppPageLayout } from '../sprint3/components/AppPageLayout'
import { errorMessage, formatCurrency, formatDate, tripStatusLabels } from './format'
import { approvalService } from './services/approval-service'
import { TripDecisionInfo } from '../trips/components/TripDecisionInfo'
import { tripFromDto, type OcrResultDto, type ReviewExpenseDto, type TripReviewDto } from './types'
import './approvals.css'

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

type Decision = { kind: 'trips' | 'expenses'; id: string; action: 'approve' | 'reject'; label: string }

function decide({ kind, id, action }: Decision, reason: string) {
  if (kind === 'expenses') return approvalService.decideExpense(id, action, reason)
  return action === 'approve' ? approvalService.approveTrip(id) : approvalService.rejectTrip(id, reason)
}

export function ApprovalDetail() {
  const { tripId = '' } = useParams()
  const { user } = useAuth()
  const [detail, setDetail] = useState<TripReviewDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [decision, setDecision] = useState<Decision | null>(null)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [decisionError, setDecisionError] = useState('')
  const decisionRef = useRef<HTMLElement>(null)
  const decisionTrigger = useRef<HTMLButtonElement | null>(null)
  const successRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    let active = true
    approvalService.getTripReview(tripId).then((value) => { if (active) setDetail(value) })
      .catch((value: unknown) => { if (active) setError(errorMessage(value)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [tripId, attempt])

  function startDecision(next: Decision, trigger: HTMLButtonElement) { decisionTrigger.current = trigger; setDecision(next); setReason(''); setDecisionError(''); setSuccess('') }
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
      const { status } = await decide(decision, reason)
      setDetail((current) => current ? decision.kind === 'trips'
        ? { ...current, status: status as TripReviewDto['status'] }
        : { ...current, expenses: current.expenses.map((expense) => expense.id === decision.id ? { ...expense, status } : expense) } : current)
      setDecision(null)
      setSuccess('Decisão registrada com sucesso.')
    } catch (value) { setDecisionError(errorMessage(value)) }
    finally { setSaving(false) }
  }

  const canDecide = detail?.status === 'aguardando_aprovacao' && detail.user_id !== user?.id
  const category = (id: string) => detail?.totals_by_category.find((item) => item.category_id === id)?.category_name ?? 'Categoria não disponível'
  function actions(kind: Decision['kind'], id: string, label: string) {
    return <div className="approval-actions">
      <Button variant="secondary" disabled={saving} onClick={(event) => startDecision({ kind, id, action: 'reject', label }, event.currentTarget)}>Rejeitar {kind === 'trips' ? 'viagem' : 'despesa'}</Button>
      <Button disabled={saving} onClick={(event) => startDecision({ kind, id, action: 'approve', label }, event.currentTarget)}>Aprovar {kind === 'trips' ? 'viagem' : 'despesa'}</Button>
    </div>
  }

  return <AppPageLayout eyebrow="Revisão de viagem" title={detail?.origin_city ?? 'Detalhe da viagem'} description="Confira cada despesa, o comprovante e a avaliação da política antes de decidir."
    actions={<Link className="approval-open" to="/app/admin/aprovacoes">← Voltar às aprovações</Link>}>
    {loading ? <p role="status">Carregando viagem…</p> : error ? <div role="alert" className="approval-error"><p>{error}</p><Button onClick={() => { setError(''); setLoading(true); setAttempt((value) => value + 1) }}>Tentar novamente</Button></div> : detail && <>
      {success && <p role="status" className="approval-success" ref={successRef} tabIndex={-1}>{success}</p>}
      <section className="approval-summary" aria-label="Resumo da viagem">
        <div><span className={`approval-badge approval-badge--${detail.status}`}>{tripStatusLabels[detail.status] ?? detail.status}</span><p>{formatDate(detail.start_date)} — {detail.end_date ? formatDate(detail.end_date) : 'Em andamento'}</p></div>
        <div><span>Total solicitado</span><strong>{formatCurrency(detail.total)}</strong><span>{detail.expenses.length} despesas</span></div>
        {canDecide && actions('trips', detail.id, 'a viagem inteira')}
      </section>
      <TripDecisionInfo
        trip={tripFromDto(detail)}
        onReopened={(reopened) => setDetail((current) => current ? { ...current, status: reopened.status, rejection_reason: reopened.rejectionReason ?? null, decided_at: null, decided_by: null } : current)}
      />
      {detail.user_id === user?.id && <p className="approval-note">Você pode consultar esta viagem, mas não pode aprovar ou rejeitar sua própria solicitação.</p>}
      {detail.status === 'encerrada' && <p className="approval-note">Esta viagem está encerrada, mas ainda não está aguardando aprovação.</p>}
      {decision && <section className="approval-decision" ref={decisionRef} tabIndex={-1} aria-labelledby="decision-title">
        <h2 id="decision-title">{decision.action === 'approve' ? 'Aprovar' : 'Rejeitar'} {decision.label}?</h2>
        <p>Confira os dados antes de confirmar. A decisão será registrada no histórico.</p>
        <form onSubmit={(event) => void submit(event)}>
          {decision.action === 'reject' && <div><label htmlFor="rejection-reason">Motivo da rejeição</label><textarea id="rejection-reason" value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={500} disabled={saving} aria-describedby="reason-help" /><p id="reason-help">Obrigatório · até 500 caracteres.</p></div>}
          {decisionError && <p role="alert" className="approval-error">{decisionError}</p>}
          <div className="approval-actions"><Button type="button" variant="secondary" onClick={() => setDecision(null)} disabled={saving}>Cancelar decisão</Button><Button type="submit" loading={saving}>Confirmar {decision.action === 'approve' ? 'aprovação' : 'rejeição'}</Button></div>
        </form>
      </section>}
      <div className="approval-category-summary">{detail.totals_by_category.map((item) => <div key={item.category_id}><span>{item.category_name}</span><strong>{formatCurrency(item.total)}</strong></div>)}</div>
      <section aria-labelledby="expenses-title"><h2 id="expenses-title">Despesas e comprovantes</h2>
        {!detail.expenses.length && <p className="approval-empty">Nenhuma despesa registrada nesta viagem.</p>}
        {detail.expenses.map((expense, index) => <article className="approval-expense" key={expense.id}>
          <div className="approval-proof">{expense.receipt ? <Receipt objectKey={expense.receipt.object_key} /> : <p className="approval-no-receipt">Sem comprovante anexado</p>}</div>
          <div className="approval-expense-data">
            <div className="approval-expense-heading"><h3>{index + 1}. {category(expense.category_id)}</h3><strong>{formatCurrency(expense.amount)}</strong></div>
            <p>{formatDate(expense.expense_date)} · {expense.status === 'revisar' ? 'Revisão necessária' : expense.status === 'aprovada' ? 'Despesa aprovada' : expense.status === 'rejeitada' ? 'Despesa rejeitada' : 'Despesa registrada'}</p>
            <span className={`approval-badge approval-badge--${expense.policy_status ?? 'pending'}`}>{({ conforme: 'Conforme a política', alerta: 'Alerta de política', violacao: 'Violação de política', pending: 'Política não avaliada' })[expense.policy_status ?? 'pending']}</span>
            {expense.policy_reasons.length > 0 && <ul className="approval-reasons">{expense.policy_reasons.map((item, i) => <li key={i}>{item}</li>)}</ul>}
            {expense.receipt && <OcrFields expense={expense} category={category} />}
            {canDecide && !['aprovada', 'rejeitada'].includes(expense.status) && actions('expenses', expense.id, `a despesa de ${formatCurrency(expense.amount)}`)}
          </div>
        </article>)}
      </section>
    </>}
  </AppPageLayout>
}
