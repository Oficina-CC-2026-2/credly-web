import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { formatCurrency, formatInstant, formatPeriod } from '../format'
import { tripHasRisk, tripRiskSummary } from '../risk'
import { approvalService } from '../services/approval-service'
import type { TeamMember } from '../types'
import { approvalQueueService, type ApprovalQueueService } from './approval-queue-service'
import {
  BATCH_APPROVAL_LIMIT,
  skipCodeLabels,
  type BatchApprovalResult,
  type QueuePage,
  type QueueTrip,
} from './types'
import './approval-queue.css'

const PAGE_SIZE = 20

// Só entra no lote a viagem que a API marcou como apta e que não traz sinal de risco.
const isBatchEligible = (trip: QueueTrip) => trip.compliant && !tripHasRisk(trip.risk)

// Viagem com correção do colaborador ou alerta de risco abre direto nas despesas a decidir.
const reviewPath = (trip: Pick<QueueTrip, 'id' | 'risk'> | undefined, id: string) =>
  `/app/admin/aprovacoes/${encodeURIComponent(id)}${trip && tripHasRisk(trip.risk) ? '#despesas-pendentes' : ''}`

// Padrão no escopo do módulo: um default inline seria uma função nova a cada render e,
// como `loadMembers` é dependência do efeito, refaria GET /users sem parar.
const defaultLoadMembers = () => approvalService.listTeamMembers()

type ApprovalQueuePageProps = {
  service?: ApprovalQueueService
  loadMembers?: () => Promise<TeamMember[]>
}

export function ApprovalQueuePage({
  service = approvalQueueService,
  loadMembers = defaultLoadMembers,
}: ApprovalQueuePageProps) {
  const [compliantOnly, setCompliantOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<QueuePage | null>(null)
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const [approving, setApproving] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const [result, setResult] = useState<BatchApprovalResult | null>(null)
  // Viagens já vistas em qualquer página: a seleção sobrevive à troca de página.
  const [knownTrips, setKnownTrips] = useState<ReadonlyMap<string, QueueTrip>>(new Map())
  const requestRef = useRef(0)
  const confirmRef = useRef<HTMLElement>(null)
  const resultRef = useRef<HTMLElement>(null)

  const load = useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true)
    setError('')
    try {
      const next = await service.listQueue({ compliantOnly, page, pageSize: PAGE_SIZE })
      if (requestId !== requestRef.current) return
      setKnownTrips((current) => new Map([...current, ...next.items.map((trip): [string, QueueTrip] => [trip.id, trip])]))
      setData(next)
    } catch (reason) {
      if (requestId === requestRef.current) setError(userFacingError(reason))
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [compliantOnly, page, service])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void load() }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [load])

  useEffect(() => {
    let active = true
    // Sem nomes o quadro mostra "Colaborador"; a falha aqui não impede a decisão.
    void loadMembers()
      .then((members) => { if (active) setNames(new Map(members.map((member) => [member.id, member.name]))) })
      .catch(() => undefined)
    return () => { active = false }
  }, [loadMembers])

  useEffect(() => { if (confirming) confirmRef.current?.focus() }, [confirming])
  useEffect(() => { if (result) resultRef.current?.focus() }, [result])

  const nameOf = (id: string) => names.get(id) ?? 'Colaborador'
  const items = useMemo(() => data?.items ?? [], [data])
  const selectableOnPage = items.filter(isBatchEligible)
  const allSelectableSelected = selectableOnPage.length > 0 && selectableOnPage.every((trip) => selected.has(trip.id))
  const limitReached = selected.size >= BATCH_APPROVAL_LIMIT
  const selectedTotal = [...selected].reduce((sum, id) => sum + Number(knownTrips.get(id)?.total ?? 0), 0)
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  function toggle(trip: QueueTrip) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(trip.id)) next.delete(trip.id)
      else if (next.size < BATCH_APPROVAL_LIMIT) next.add(trip.id)
      return next
    })
  }

  function togglePage() {
    setSelected((current) => {
      const next = new Set(current)
      if (allSelectableSelected) {
        for (const trip of selectableOnPage) next.delete(trip.id)
      } else {
        for (const trip of selectableOnPage) {
          if (next.size >= BATCH_APPROVAL_LIMIT) break
          next.add(trip.id)
        }
      }
      return next
    })
  }

  function changeFilter(next: boolean) {
    setCompliantOnly(next)
    setPage(1)
  }

  async function approveSelected() {
    setApproving(true)
    setDialogError('')
    try {
      const outcome = await service.approveBatch([...selected])
      setConfirming(false)
      setResult(outcome)
      setSelected(new Set())
    } catch (reason) {
      // 503: a trilha de auditoria falhou e nada foi aprovado; a seleção continua para tentar de novo.
      setDialogError(userFacingError(reason))
    } finally {
      setApproving(false)
    }
  }

  function closeResult() {
    setResult(null)
    void load()
  }

  const tripLabel = (id: string) => {
    const trip = knownTrips.get(id)
    return trip ? `${nameOf(trip.userId)} · Saída de ${trip.originCity} · ${formatPeriod(trip.startDate, trip.endDate)}` : id
  }

  return (
    <AppPageLayout
      eyebrow="Gestão"
      title="Fila de aprovação"
      description="Viagens enviadas pela equipe, das mais antigas para as mais novas. Selecione as aptas ao lote para aprovar de uma vez."
      actions={(
        <>
          <Link className="text-link" to="/app/admin/aprovacoes">Ver quadro Kanban</Link>
          <Button type="button" variant="secondary" onClick={() => { if (!loading) void load() }} aria-disabled={loading}>Atualizar</Button>
        </>
      )}
    >
      <FeedbackMessage tone="error">{error}</FeedbackMessage>

      <section className="settings-card approval-queue" aria-labelledby="approval-queue-title">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Aguardando decisão</p>
            <h2 id="approval-queue-title">Viagens na fila{data ? ` (${data.total})` : ''}</h2>
          </div>
          <label className="approval-queue__filter">
            <input type="checkbox" checked={compliantOnly} onChange={(event) => changeFilter(event.target.checked)} />
            Somente aptas ao lote
          </label>
        </div>
        <p className="approval-queue__note">
          Viagens com correção do colaborador ou alerta de risco não entram no lote: revise as despesas e aprove a viagem individualmente.
        </p>

        {loading && !data ? (
          <div className="panel-state" aria-busy="true"><p role="status">Carregando a fila…</p></div>
        ) : data && items.length === 0 ? (
          <div className="empty-state" role="status">
            <strong>{compliantOnly ? 'Nenhuma viagem apta ao lote na fila' : 'Nenhuma viagem esperando decisão'}</strong>
            <p>Quando a equipe enviar viagens para aprovação, elas aparecem aqui.</p>
          </div>
        ) : data ? (
          <div className="rule-table-wrapper">
            <table className="rule-table approval-queue__table" aria-busy={loading}>
              <caption className="sr-only">Viagens aguardando aprovação</caption>
              <thead>
                <tr>
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label="Selecionar as viagens aptas ao lote desta página"
                      checked={allSelectableSelected}
                      disabled={selectableOnPage.length === 0}
                      onChange={togglePage}
                    />
                  </th>
                  <th scope="col">Colaborador</th>
                  <th scope="col">Viagem</th>
                  <th scope="col">Despesas</th>
                  <th scope="col">Total</th>
                  <th scope="col">Aptidão</th>
                  <th scope="col"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((trip) => {
                  const checked = selected.has(trip.id)
                  return (
                    <tr key={trip.id} className={checked ? 'approval-queue__row--selected' : undefined}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Selecionar a viagem de ${nameOf(trip.userId)} saindo de ${trip.originCity}`}
                          checked={checked}
                          disabled={!isBatchEligible(trip) || (!checked && limitReached)}
                          onChange={() => toggle(trip)}
                        />
                      </td>
                      <td>{nameOf(trip.userId)}</td>
                      <td>
                        <strong>Saída de {trip.originCity}</strong>
                        <small className="approval-queue__meta">{formatPeriod(trip.startDate, trip.endDate)}</small>
                        {trip.submittedAt ? <small className="approval-queue__meta">Enviada em {formatInstant(trip.submittedAt)}</small> : null}
                      </td>
                      <td>{trip.expenseCount}</td>
                      <td>{formatCurrency(trip.total)}</td>
                      <td>
                        {isBatchEligible(trip)
                          ? <span className="status-badge">Apta ao lote</span>
                          : (
                            <>
                              <span className="status-badge status-badge--pending">Não apta ao lote</span>
                              <small className="approval-queue__meta">{trip.noncomplianceReason?.trim() || 'Motivo não informado'}</small>
                            </>
                          )}
                        {tripHasRisk(trip.risk) ? (
                          <div className="approval-queue__risk">
                            <span className="status-badge status-badge--violacao">Alerta de risco</span>
                            {tripRiskSummary(trip.risk) ? <small className="approval-queue__meta">{tripRiskSummary(trip.risk)}</small> : null}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <Link className="text-link" to={reviewPath(trip, trip.id)}>
                          {tripHasRisk(trip.risk) ? 'Revisar despesas' : 'Revisar'}{' '}
                          <span className="sr-only">{tripHasRisk(trip.risk) ? 'da' : 'a'} viagem de {nameOf(trip.userId)} saindo de {trip.originCity}</span>
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {data && data.total > data.pageSize ? (
          <nav className="notification-pager" aria-label="Paginação da fila">
            <Button type="button" variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Anterior</Button>
            <span aria-live="polite">Página {page} de {totalPages}</span>
            <Button type="button" variant="secondary" disabled={page >= totalPages || loading} onClick={() => setPage((current) => current + 1)}>Próxima</Button>
          </nav>
        ) : null}
      </section>

      <div className="approval-queue__bar" role="region" aria-label="Aprovação em lote">
        <p aria-live="polite">
          {selected.size === 0
            ? `Selecione até ${BATCH_APPROVAL_LIMIT} viagens aptas ao lote.`
            : `${selected.size} ${selected.size === 1 ? 'viagem selecionada' : 'viagens selecionadas'} · ${formatCurrency(selectedTotal)}${limitReached ? ` · limite de ${BATCH_APPROVAL_LIMIT} atingido` : ''}`}
        </p>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>Limpar seleção</Button>
          <Button type="button" disabled={selected.size === 0} onClick={() => { setDialogError(''); setConfirming(true) }}>
            Aprovar selecionadas
          </Button>
        </div>
      </div>

      {confirming ? (
        <div className="dialog-backdrop">
          <section
            ref={confirmRef}
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="batch-confirm-title"
            tabIndex={-1}
            onKeyDown={(event) => { if (event.key === 'Escape' && !approving) setConfirming(false) }}
          >
            <h2 id="batch-confirm-title">Aprovar {selected.size} {selected.size === 1 ? 'viagem' : 'viagens'}?</h2>
            <p>
              O total aprovado é de {formatCurrency(selectedTotal)}. A decisão é registrada no histórico
              e as viagens que não estiverem aptas serão ignoradas e listadas no resultado.
            </p>
            {dialogError ? <FeedbackMessage tone="error">{dialogError}</FeedbackMessage> : null}
            <div className="form-actions">
              <Button type="button" variant="secondary" disabled={approving} onClick={() => setConfirming(false)}>Cancelar</Button>
              <Button type="button" loading={approving} onClick={() => void approveSelected()}>Confirmar aprovação</Button>
            </div>
          </section>
        </div>
      ) : null}

      {result ? (
        <div className="dialog-backdrop">
          <section
            ref={resultRef}
            className="confirm-dialog approval-queue__result"
            role="dialog"
            aria-modal="true"
            aria-labelledby="batch-result-title"
            tabIndex={-1}
            onKeyDown={(event) => { if (event.key === 'Escape') closeResult() }}
          >
            <h2 id="batch-result-title">Resultado da aprovação em lote</h2>
            <p role="status">
              {result.approved.length} {result.approved.length === 1 ? 'viagem aprovada' : 'viagens aprovadas'}
              {result.skipped.length > 0 ? ` · ${result.skipped.length} ${result.skipped.length === 1 ? 'ignorada' : 'ignoradas'}` : ''}.
            </p>
            {result.approved.length > 0 ? (
              <ul className="approval-queue__result-list" aria-label="Viagens aprovadas">
                {result.approved.map((trip) => <li key={trip.id}>{tripLabel(trip.id)}</li>)}
              </ul>
            ) : null}
            {result.skipped.length > 0 ? (
              <>
                <h3>Viagens ignoradas</h3>
                <ul className="approval-queue__result-list approval-queue__result-list--skipped" aria-label="Viagens ignoradas">
                  {result.skipped.map((item) => (
                    <li key={item.tripId}>
                      <strong>{tripLabel(item.tripId)}</strong>
                      <span>{skipCodeLabels[item.code] ?? 'Viagem ignorada'}</span>
                      <small>{item.reason?.trim() || 'Motivo não informado'}</small>
                      <Link className="text-link" to={reviewPath(knownTrips.get(item.tripId), item.tripId)}>
                        Revisar{' '}<span className="sr-only">{tripLabel(item.tripId)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            <div className="form-actions">
              <Button type="button" onClick={closeResult}>Fechar</Button>
            </div>
          </section>
        </div>
      ) : null}
    </AppPageLayout>
  )
}
