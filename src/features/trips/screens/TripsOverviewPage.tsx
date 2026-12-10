import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { formatInstant, formatPeriod, tripStatusLabels } from '../../approvals/format'
import type { Trip, TripStatus } from '../../approvals/types'
import { PaymentStatusBadge } from '../../payments/components/PaymentStatusBadge'
import { paymentService, type PaymentService } from '../../payments/payment-service'
import type { TripPayment } from '../../payments/types'
import { useAuth } from '../../auth/use-auth'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { tripService, type TripFilters, type TripPage, type TripService } from '../services/trip-service'
import '../trips.css'

const PAGE_SIZE = 20
const statusOptions = Object.keys(tripStatusLabels) as TripStatus[]

type FilterDraft = { status: TripStatus | ''; from: string; to: string }
const emptyDraft: FilterDraft = { status: '', from: '', to: '' }

const statusBadge: Record<TripStatus, string> = {
  aberta: 'status-badge status-badge--pending',
  encerrada: 'status-badge status-badge--pending',
  aguardando_aprovacao: 'status-badge status-badge--pending',
  aprovada: 'status-badge',
  rejeitada: 'status-badge status-badge--error',
}

type TripsOverviewPageProps = {
  service?: Pick<TripService, 'listTrips'>
  // Situação de pagamento das viagens aprovadas (GET /payments/trips), só para a coluna "Pagamento".
  payments?: Pick<PaymentService, 'loadPaymentIndex'>
}

// Visão somente leitura das viagens do tenant (GET /trips com filtros), para admin e financeiro.
export function TripsOverviewPage({ service = tripService, payments = paymentService }: TripsOverviewPageProps) {
  const { role } = useAuth()
  const [draft, setDraft] = useState<FilterDraft>(emptyDraft)
  const [applied, setApplied] = useState<FilterDraft>(emptyDraft)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<TripPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [rangeError, setRangeError] = useState('')
  // Índice de pagamento por viagem. A falha dele não derruba a tela: só some a situação de pagamento.
  const [paymentIndex, setPaymentIndex] = useState<ReadonlyMap<string, TripPayment> | null>(null)
  const [paymentsUnavailable, setPaymentsUnavailable] = useState(false)
  const requestRef = useRef(0)
  const paymentsRequestRef = useRef(0)

  const load = useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true)
    setError('')
    const filters: TripFilters = { page, pageSize: PAGE_SIZE }
    if (applied.status) filters.status = applied.status
    if (applied.from) filters.from = applied.from
    if (applied.to) filters.to = applied.to
    try {
      const result = await service.listTrips(filters)
      if (requestId === requestRef.current) setData(result)
    } catch (reason) {
      if (requestId === requestRef.current) setError(userFacingError(reason))
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [applied, page, service])

  const loadPayments = useCallback(async () => {
    const requestId = ++paymentsRequestRef.current
    try {
      const index = await payments.loadPaymentIndex()
      if (requestId !== paymentsRequestRef.current) return
      setPaymentIndex(index)
      setPaymentsUnavailable(false)
    } catch {
      if (requestId !== paymentsRequestRef.current) return
      setPaymentIndex(null)
      setPaymentsUnavailable(true)
    }
  }, [payments])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void load() }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [load])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void loadPayments() }, 0)
    return () => {
      globalThis.clearTimeout(timer)
      paymentsRequestRef.current += 1
    }
  }, [loadPayments])

  function applyFilters(event: FormEvent) {
    event.preventDefault()
    if (draft.from && draft.to && draft.from > draft.to) {
      setRangeError('A data inicial não pode ser depois da final.')
      return
    }
    setRangeError('')
    setPage(1)
    setApplied(draft)
  }

  function clearFilters() {
    setRangeError('')
    setDraft(emptyDraft)
    setPage(1)
    setApplied(emptyDraft)
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  // Só viagem aprovada tem pagamento. Aprovada fora do índice (mais antiga que o limite dele) ou
  // com o índice fora do ar mostra "—", como as demais.
  function paymentOf(trip: Trip) {
    const payment = trip.status === 'aprovada' ? paymentIndex?.get(trip.id) : undefined
    return payment ? <PaymentStatusBadge status={payment.paymentStatus} /> : '—'
  }

  return (
    <AppPageLayout
      eyebrow={role === 'admin' ? 'Gestão' : 'Financeiro'}
      title="Viagens da empresa"
      description="Consulte as viagens de todo o tenant, com a decisão do gestor e a situação do pagamento. Aqui nada se altera: a aprovação é do gestor e o pagamento, do financeiro."
    >
      <section className="settings-card" aria-labelledby="trips-overview-title">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Somente leitura</p>
            <h2 id="trips-overview-title">Viagens{data ? ` (${data.total})` : ''}</h2>
          </div>
          <Button type="button" variant="secondary" onClick={() => { void load(); void loadPayments() }} disabled={loading}>Atualizar</Button>
        </div>
        <form className="trips-filters" onSubmit={applyFilters} noValidate>
          <div className="field-group">
            <label htmlFor="trips-status">Status</label>
            <select id="trips-status" value={draft.status} onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value as TripStatus | '' }))}>
              <option value="">Todos</option>
              {statusOptions.map((status) => <option key={status} value={status}>{tripStatusLabels[status]}</option>)}
            </select>
          </div>
          <div className="field-group">
            <label htmlFor="trips-from">Início a partir de</label>
            <input id="trips-from" type="date" value={draft.from} onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))} />
          </div>
          <div className="field-group">
            <label htmlFor="trips-to">Início até</label>
            <input id="trips-to" type="date" value={draft.to} onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))} aria-invalid={Boolean(rangeError)} />
          </div>
          <div className="form-actions">
            <Button type="button" variant="secondary" onClick={clearFilters}>Limpar</Button>
            <Button type="submit">Filtrar</Button>
          </div>
        </form>
        {rangeError ? <p className="field-error" role="alert">{rangeError}</p> : null}
        {paymentsUnavailable ? <p className="trips-note" role="status">Situação de pagamento indisponível</p> : null}
        <FeedbackMessage tone="error">{error}</FeedbackMessage>

        {loading && !data ? (
          <div className="panel-state" aria-busy="true"><p role="status">Carregando viagens…</p></div>
        ) : data && data.items.length === 0 ? (
          <div className="empty-state" role="status"><strong>Nenhuma viagem encontrada</strong><p>Ajuste os filtros para ver outras viagens.</p></div>
        ) : data ? (
          <div className="rule-table-wrapper">
            <table className="rule-table" aria-busy={loading}>
              <caption className="sr-only">Viagens da empresa</caption>
              <thead>
                <tr><th scope="col">Viagem</th><th scope="col">Status</th><th scope="col">Decisão</th><th scope="col">Pagamento</th></tr>
              </thead>
              <tbody>
                {data.items.map((trip) => (
                  <tr key={trip.id}>
                    <td>
                      <strong>Saída de {trip.originCity}</strong>
                      <small className="trip-meta">{formatPeriod(trip.startDate, trip.endDate)}</small>
                    </td>
                    <td><span className={statusBadge[trip.status]}>{tripStatusLabels[trip.status]}</span></td>
                    <td>
                      {trip.decidedBy || trip.decidedAt
                        ? <span>{trip.decidedBy?.name ?? 'Gestor'}{trip.decidedAt ? ` em ${formatInstant(trip.decidedAt)}` : ''}</span>
                        : '—'}
                      {trip.status === 'rejeitada' && trip.rejectionReason
                        ? <small className="trip-meta">Motivo: {trip.rejectionReason}</small>
                        : null}
                    </td>
                    <td>{paymentOf(trip)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {data && data.total > PAGE_SIZE ? (
          <nav className="notification-pager" aria-label="Paginação das viagens">
            <Button type="button" variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Anterior</Button>
            <span aria-live="polite">Página {page} de {totalPages}</span>
            <Button type="button" variant="secondary" disabled={page >= totalPages || loading} onClick={() => setPage((current) => current + 1)}>Próxima</Button>
          </nav>
        ) : null}
      </section>
    </AppPageLayout>
  )
}
