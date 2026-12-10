import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { formatCurrency, formatInstant } from '../../approvals/format'
import { ApiError } from '../../auth/services/auth-errors'
import { useAuth } from '../../auth/use-auth'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { CreateBatchDialog } from '../components/CreateBatchDialog'
import { PaymentStatusBadge } from '../components/PaymentStatusBadge'
import { pluralTrips, sumAmounts } from '../components/totals'
import { BATCH_TRIP_LIMIT, paymentService, type PaymentService } from '../payment-service'
import { canOperatePayments } from '../permissions'
import { paymentStatuses, paymentStatusLabels, type Page, type PaymentBatch, type PaymentStatus, type TripPayment } from '../types'
import '../payments.css'

const PAGE_SIZE = 20

type StatusFilter = PaymentStatus | ''
type PaymentsQueueService = Pick<PaymentService, 'listTrips' | 'createBatch'>

// Viagem que o financeiro pode pôr num lote: pendente, ou com pagamento que falhou antes.
const isBatchable = (trip: TripPayment) => trip.paymentStatus === 'pendente' || trip.paymentStatus === 'falhou'

// O 409 de criação de lote lista os ids das viagens indisponíveis depois dos dois-pontos.
function unavailableTripIds(message: string, candidates: ReadonlySet<string>): string[] {
  const tokens = message.split(':').slice(1).join(':').split(/[\s,;]+/)
  return tokens.filter((token) => candidates.has(token))
}

// Fila de pagamento: viagens aprovadas com a situação do reembolso. O financeiro seleciona as
// pendentes (ou que falharam) e cria o lote; o admin acompanha em leitura.
export function PaymentsQueuePage({ service = paymentService }: { service?: PaymentsQueueService }) {
  const { user, role } = useAuth()
  const canOperate = canOperatePayments(role)
  const lotesPath = role === 'admin' ? '/app/admin/lotes' : '/app/financeiro/lotes'

  const [status, setStatus] = useState<StatusFilter>(canOperate ? 'pendente' : '')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Page<TripPayment> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  // Viagens já vistas em qualquer página: a seleção sobrevive à troca de página e de filtro.
  const [knownTrips, setKnownTrips] = useState<ReadonlyMap<string, TripPayment>>(new Map())
  const [confirming, setConfirming] = useState(false)
  const [creating, setCreating] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const [created, setCreated] = useState<PaymentBatch | null>(null)
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true)
    setError('')
    try {
      const next = await service.listTrips({ ...(status ? { paymentStatus: status } : {}), page, pageSize: PAGE_SIZE })
      if (requestId !== requestRef.current) return
      // Depois de criar um lote a última página pode ter esvaziado: volta para a que ainda existe.
      if (next.items.length === 0 && next.total > 0 && page > 1) {
        setPage(Math.max(1, Math.ceil(next.total / PAGE_SIZE)))
        return
      }
      setKnownTrips((current) => new Map([...current, ...next.items.map((trip): [string, TripPayment] => [trip.tripId, trip])]))
      setData(next)
    } catch (reason) {
      if (requestId === requestRef.current) {
        setData(null)
        setError(userFacingError(reason))
      }
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [page, service, status])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void load() }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [load])

  const items = useMemo(() => data?.items ?? [], [data])
  const isOwn = (trip: TripPayment) => Boolean(user) && trip.ownerId === user?.id
  const selectableOnPage = canOperate ? items.filter((trip) => isBatchable(trip) && !isOwn(trip)) : []
  const allSelectableSelected = selectableOnPage.length > 0 && selectableOnPage.every((trip) => selected.has(trip.tripId))
  const limitReached = selected.size >= BATCH_TRIP_LIMIT
  const selectedTotal = sumAmounts([...selected].map((id) => knownTrips.get(id)?.total))
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  function toggle(trip: TripPayment) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(trip.tripId)) next.delete(trip.tripId)
      else if (next.size < BATCH_TRIP_LIMIT) next.add(trip.tripId)
      return next
    })
  }

  function togglePage() {
    setSelected((current) => {
      const next = new Set(current)
      if (allSelectableSelected) {
        for (const trip of selectableOnPage) next.delete(trip.tripId)
      } else {
        for (const trip of selectableOnPage) {
          if (next.size >= BATCH_TRIP_LIMIT) break
          next.add(trip.tripId)
        }
      }
      return next
    })
  }

  function changeStatus(next: StatusFilter) {
    setStatus(next)
    setPage(1)
  }

  const tripLabel = (id: string) => {
    const trip = knownTrips.get(id)
    return trip ? `${trip.ownerName} · Saída de ${trip.originCity}` : id
  }

  async function createBatch() {
    setCreating(true)
    setDialogError('')
    try {
      const batch = await service.createBatch([...selected])
      setConfirming(false)
      setSelected(new Set())
      setCreated(batch)
      void load()
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        // Nada foi criado. Tira da seleção o que a API apontou, recarrega a fila e explica.
        const unavailable = unavailableTripIds(reason.message, selected)
        if (unavailable.length > 0) {
          setSelected((current) => new Set([...current].filter((id) => !unavailable.includes(id))))
        }
        const what = unavailable.length > 0
          ? `Estas viagens não estão mais disponíveis para pagamento: ${unavailable.map(tripLabel).join('; ')}.`
          : `${reason.message}.`
        setDialogError(`${what} Elas podem já estar em outro lote, ter sido pagas ou estar sem valor a reembolsar. A fila foi atualizada: revise a seleção e confirme de novo.`)
        void load()
      } else {
        // 403 (viagem do próprio financeiro) e 503 (trilha de auditoria fora do ar; nada foi alterado):
        // a seleção continua para tentar de novo.
        setDialogError(userFacingError(reason))
      }
    } finally {
      setCreating(false)
    }
  }

  const heading = canOperate ? 'Fila de pagamento' : 'Situação de pagamento'

  return (
    <AppPageLayout
      eyebrow={canOperate ? 'Financeiro' : 'Gestão'}
      title="Pagamentos"
      description={canOperate
        ? 'Viagens aprovadas aguardando reembolso. Selecione as pendentes para criar um lote de pagamento.'
        : 'Acompanhe a situação do reembolso das viagens aprovadas.'}
      actions={<Button type="button" variant="secondary" onClick={() => { if (!loading) void load() }} aria-disabled={loading}>Atualizar</Button>}
    >
      <FeedbackMessage tone="error">{error}</FeedbackMessage>
      <FeedbackMessage tone="success">
        {created ? (
          <span className="payments-notice">
            Lote criado com {pluralTrips(created.trips.length)} · {formatCurrency(created.total)}.{' '}
            <Link to={`${lotesPath}?lote=${encodeURIComponent(created.id)}`}>Ver o lote</Link>
          </span>
        ) : null}
      </FeedbackMessage>

      <section className="settings-card" aria-labelledby="payments-queue-title">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">{heading}</p>
            <h2 id="payments-queue-title">Viagens aprovadas{data ? ` (${data.total})` : ''}</h2>
          </div>
        </div>

        {!canOperate ? <p className="payments-note">Somente leitura: quem cria lote e registra o pagamento é o financeiro.</p> : null}

        <div className="payments-filter">
          <div className="field-group">
            <label htmlFor="payments-status">Situação do pagamento</label>
            <select id="payments-status" value={status} onChange={(event) => changeStatus(event.target.value as StatusFilter)}>
              <option value="">Todas</option>
              {paymentStatuses.map((item) => <option key={item} value={item}>{paymentStatusLabels[item]}</option>)}
            </select>
            {canOperate ? <small>Viagens com pagamento que falhou ficam em &quot;Falhou&quot; e podem entrar em um novo lote.</small> : null}
          </div>
        </div>

        {loading && !data ? (
          <div className="panel-state" aria-busy="true"><p role="status">Carregando as viagens…</p></div>
        ) : data && items.length === 0 ? (
          <div className="empty-state" role="status">
            <strong>{status ? 'Nenhuma viagem com essa situação' : 'Nenhuma viagem aprovada'}</strong>
            <p>{status ? 'Escolha outra situação para ver mais viagens.' : 'Quando o gestor aprovar viagens, elas aparecem aqui.'}</p>
          </div>
        ) : data ? (
          <div className="rule-table-wrapper">
            <table className="rule-table payments-table" aria-busy={loading}>
              <caption className="sr-only">Viagens aprovadas e a situação do pagamento</caption>
              <thead>
                <tr>
                  {canOperate ? (
                    <th scope="col">
                      <input
                        type="checkbox"
                        aria-label="Selecionar as viagens pendentes ou com falha desta página"
                        checked={allSelectableSelected}
                        disabled={selectableOnPage.length === 0}
                        onChange={togglePage}
                      />
                    </th>
                  ) : null}
                  <th scope="col">Colaborador</th>
                  <th scope="col">Viagem</th>
                  <th scope="col">Aprovada em</th>
                  <th scope="col" className="payments-amount">Valor a reembolsar</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {items.map((trip) => {
                  const checked = selected.has(trip.tripId)
                  const own = isOwn(trip)
                  const noteId = `payments-own-${trip.tripId}`
                  return (
                    <tr key={trip.tripId} className={checked ? 'payments-row--selected' : undefined}>
                      {canOperate ? (
                        <td>
                          {isBatchable(trip) ? (
                            <input
                              type="checkbox"
                              aria-label={`Selecionar a viagem de ${trip.ownerName} saindo de ${trip.originCity}`}
                              aria-describedby={own ? noteId : undefined}
                              checked={checked}
                              disabled={own || (!checked && limitReached)}
                              onChange={() => toggle(trip)}
                            />
                          ) : null}
                        </td>
                      ) : null}
                      <td>{trip.ownerName}</td>
                      <td>
                        <strong>Saída de {trip.originCity}</strong>
                        {canOperate && own && isBatchable(trip) ? (
                          <small className="payments-own-note" id={noteId}>Esta viagem é sua: o reembolso precisa ser pago por outra pessoa do financeiro.</small>
                        ) : null}
                      </td>
                      <td>
                        {trip.approvedAt ? formatInstant(trip.approvedAt) : '—'}
                        {trip.approvedByName ? <small className="payments-meta">Por {trip.approvedByName}</small> : null}
                      </td>
                      <td className="payments-amount">{formatCurrency(trip.total)}</td>
                      <td>
                        <PaymentStatusBadge status={trip.paymentStatus} />
                        {trip.paymentStatus === 'paga' ? (
                          <>
                            {trip.paymentReference ? <small className="payments-meta">Referência: {trip.paymentReference}</small> : null}
                            {trip.paidAt ? <small className="payments-meta">Paga em {formatInstant(trip.paidAt)}</small> : null}
                          </>
                        ) : null}
                        {trip.paymentStatus === 'falhou' && trip.failureReason ? (
                          <small className="payments-meta">Motivo: {trip.failureReason}</small>
                        ) : null}
                        {trip.batchId ? (
                          <small className="payments-meta">
                            <Link
                              className="text-link"
                              to={`${lotesPath}?lote=${encodeURIComponent(trip.batchId)}`}
                              aria-label={`${trip.paymentStatus === 'em_lote' ? 'Abrir' : 'Ver'} o lote da viagem de ${trip.ownerName} saindo de ${trip.originCity}`}
                            >
                              {trip.paymentStatus === 'em_lote' ? 'Abrir lote' : 'Ver lote'}
                            </Link>
                          </small>
                        ) : null}
                      </td>
                    </tr>
                  )
                })}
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

      {canOperate ? (
        <div className="payments-bar" role="region" aria-label="Criação de lote">
          <p aria-live="polite">
            {selected.size === 0
              ? `Selecione até ${BATCH_TRIP_LIMIT} viagens pendentes ou com falha.`
              : `${selected.size} ${selected.size === 1 ? 'viagem selecionada' : 'viagens selecionadas'} · ${formatCurrency(selectedTotal)}${limitReached ? ` · limite de ${BATCH_TRIP_LIMIT} atingido` : ''}`}
          </p>
          <div className="form-actions">
            <Button type="button" variant="secondary" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>Limpar seleção</Button>
            <Button type="button" disabled={selected.size === 0} onClick={() => { setDialogError(''); setCreated(null); setConfirming(true) }}>
              Criar lote
            </Button>
          </div>
        </div>
      ) : null}

      {confirming ? (
        <CreateBatchDialog
          count={selected.size}
          total={selectedTotal}
          busy={creating}
          error={dialogError}
          onConfirm={() => void createBatch()}
          onClose={() => setConfirming(false)}
        />
      ) : null}
    </AppPageLayout>
  )
}
