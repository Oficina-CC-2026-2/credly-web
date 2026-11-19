import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { ApiError, InvalidCredentialsError } from '../../auth/services/auth-errors'
import { useAuth } from '../../auth/use-auth'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { browserAnalysisStorage, createAnalysisStore, type AnalysisStorage } from '../analysis-store'
import { boardColumns, buildBoard, decisionAvailability, type BoardColumnId } from '../approval-board'
import { TripDecisionActions } from '../components/TripDecisionActions'
import { TripExpensesTable } from '../components/TripExpensesTable'
import { formatPeriod } from '../format'
import { approvalService, type ApprovalService } from '../services/approval-service'
import type { Trip, TripDetail } from '../types'
import '../approvals.css'

type ApprovalBoardPageProps = {
  service?: ApprovalService
  storage?: AnalysisStorage | null
}

type DetailState =
  | { status: 'loading' }
  | { status: 'ready'; detail: TripDetail }
  | { status: 'error'; message: string }

const emptyColumnText: Record<BoardColumnId, string> = {
  aguardando: 'Nenhuma viagem esperando decisão.',
  em_analise: 'Abra uma viagem aguardando para analisá-la.',
  aprovado: 'Nenhuma viagem aprovada.',
  rejeitado: 'Nenhuma viagem rejeitada.',
}

const columnBadge: Record<BoardColumnId, { label: string; className: string }> = {
  aguardando: { label: 'Aguardando', className: 'status-badge status-badge--pending' },
  em_analise: { label: 'Em análise', className: 'status-badge status-badge--analysis' },
  aprovado: { label: 'Aprovada', className: 'status-badge' },
  rejeitado: { label: 'Rejeitada', className: 'status-badge status-badge--error' },
}

// O ApiClient lança InvalidCredentialsError ("E-mail ou senha inválidos.") quando
// a renovação da sessão falha; nesta tela isso significa sessão expirada.
function approvalErrorMessage(error: unknown) {
  if (error instanceof InvalidCredentialsError) return 'Sua sessão expirou. Entre novamente para continuar.'
  return userFacingError(error)
}

export function ApprovalBoardPage({ service = approvalService, storage = browserAnalysisStorage() }: ApprovalBoardPageProps) {
  const { user } = useAuth()
  const tenantId = user?.tenantId ?? null
  const userId = user?.id ?? null
  const store = useMemo(
    () => (tenantId && userId ? createAnalysisStore(storage, tenantId, userId) : null),
    [storage, tenantId, userId],
  )

  const [trips, setTrips] = useState<Trip[]>([])
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map())
  const [inAnalysis, setInAnalysis] = useState<ReadonlySet<string>>(() => store?.ids() ?? new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [openTrip, setOpenTrip] = useState<Trip | null>(null)
  const [detail, setDetail] = useState<DetailState>({ status: 'loading' })
  const [dialogError, setDialogError] = useState('')
  const [deciding, setDeciding] = useState<ReadonlySet<string>>(new Set())
  const [focusTripId, setFocusTripId] = useState<string | null>(null)

  // Id da viagem mostrada no detalhe: respostas de outra viagem são descartadas.
  const openTripIdRef = useRef<string | null>(null)
  const decidingRef = useRef(new Set<string>())
  // Só a lista pedida por último é aplicada (Atualizar e a recarga pós-decisão podem se cruzar).
  const listRequestRef = useRef(0)
  const tripsRef = useRef<Trip[]>([])
  const dialogRef = useRef<HTMLElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)

  const applyTrips = useCallback((list: Trip[]) => {
    tripsRef.current = list
    setTrips(list)
    if (store) {
      store.keepOnly(list.filter((trip) => trip.status === 'aguardando_aprovacao').map((trip) => trip.id))
      setInAnalysis(store.ids())
    }
  }, [store])

  const replaceTrip = useCallback((updated: Trip) => {
    applyTrips(tripsRef.current.map((trip) => (trip.id === updated.id ? updated : trip)))
  }, [applyTrips])

  const load = useCallback(async () => {
    const requestId = ++listRequestRef.current
    setLoading(true); setError('')
    try {
      const [list, members] = await Promise.all([
        service.listTrips(),
        service.listTeamMembers().catch(() => []), // sem nomes, o card mostra "Colaborador"
      ])
      if (requestId !== listRequestRef.current) return
      setNames(new Map(members.map((member) => [member.id, member.name])))
      applyTrips(list)
    } catch (reason) {
      if (requestId === listRequestRef.current) setError(approvalErrorMessage(reason))
    } finally {
      setLoading(false)
    }
  }, [applyTrips, service])

  const reloadTrips = useCallback(async () => {
    const requestId = ++listRequestRef.current
    try {
      const list = await service.listTrips()
      if (requestId === listRequestRef.current) applyTrips(list)
    } catch (reason) {
      if (requestId === listRequestRef.current) setError(approvalErrorMessage(reason))
    }
  }, [applyTrips, service])

  useEffect(() => { const timer = globalThis.setTimeout(() => { void load() }, 0); return () => globalThis.clearTimeout(timer) }, [load])
  useEffect(() => { if (openTrip) dialogRef.current?.focus() }, [openTrip])
  useEffect(() => {
    if (!focusTripId || openTrip) return
    const cards = boardRef.current?.querySelectorAll<HTMLElement>('[data-trip-id]') ?? []
    for (const card of cards) {
      if (card.dataset.tripId === focusTripId) { card.focus(); break }
    }
  }, [focusTripId, openTrip, trips, inAnalysis])

  const board = useMemo(() => buildBoard(trips, { tenantId, inAnalysis }), [trips, tenantId, inAnalysis])

  if (!user) return null
  const currentUser = user
  const nameOf = (id: string) => names.get(id) ?? 'Colaborador'

  function closeDetail() {
    setFocusTripId(openTripIdRef.current)
    openTripIdRef.current = null
    setOpenTrip(null)
    setDialogError('')
  }

  async function openDetail(trip: Trip) {
    setSuccess(''); setDialogError(''); setFocusTripId(null)
    openTripIdRef.current = trip.id
    setOpenTrip(trip)
    setDetail({ status: 'loading' })
    try {
      const loaded = await service.getTripDetail(trip.id)
      if (openTripIdRef.current !== trip.id) return
      // O detalhe é mais recente que a lista: outro gestor pode ter decidido antes.
      const latest = loaded.trip
      if (latest.status !== trip.status) replaceTrip(latest)
      setOpenTrip(latest)
      setDetail({ status: 'ready', detail: loaded })
      if (decisionAvailability(latest, currentUser).allowed && store && !store.ids().has(latest.id)) {
        store.mark(latest.id)
        setInAnalysis(store.ids())
      }
    } catch (reason) {
      if (openTripIdRef.current === trip.id) setDetail({ status: 'error', message: approvalErrorMessage(reason) })
    }
  }

  function backToWaiting(trip: Trip) {
    if (store) {
      store.unmark(trip.id)
      setInAnalysis(store.ids())
    }
    closeDetail()
  }

  async function decide(trip: Trip, decision: 'approve' | 'reject', rejectionReason = '') {
    if (decidingRef.current.has(trip.id)) return
    decidingRef.current.add(trip.id); setDeciding(new Set(decidingRef.current))
    setError(''); setSuccess(''); setDialogError('')
    try {
      const updated = decision === 'approve'
        ? await service.approveTrip(trip.id)
        : await service.rejectTrip(trip.id, rejectionReason)
      store?.unmark(trip.id)
      replaceTrip(updated) // o quadro reflete a decisão mesmo se a recarga abaixo falhar
      if (openTripIdRef.current === trip.id) closeDetail()
      setSuccess(decision === 'approve' ? 'Viagem aprovada.' : 'Viagem rejeitada.')
      await reloadTrips()
    } catch (reason) {
      if (reason instanceof ApiError && (reason.status === 404 || reason.status === 409)) {
        // outro gestor decidiu antes, ou a viagem não está mais disponível: atualiza o quadro
        if (openTripIdRef.current === trip.id) closeDetail()
        setError(reason.message)
        await reloadTrips()
      } else if (openTripIdRef.current === trip.id) {
        setDialogError(approvalErrorMessage(reason))
      } else {
        setError(approvalErrorMessage(reason))
      }
    } finally {
      decidingRef.current.delete(trip.id); setDeciding(new Set(decidingRef.current))
    }
  }

  return (
    <AppPageLayout
      eyebrow="Sprint 5 · S5-09"
      title="Aprovação de viagens"
      description="Acompanhe as viagens enviadas pela equipe e decida cada uma."
      actions={<Button type="button" variant="secondary" onClick={() => void load()} disabled={loading}>Atualizar</Button>}
    >
      <FeedbackMessage tone="success">{success}</FeedbackMessage>
      <FeedbackMessage tone="error">{error}</FeedbackMessage>

      {loading ? (
        <div className="panel-state" aria-busy="true"><p role="status">Carregando viagens…</p></div>
      ) : (
        <div className="approval-board" ref={boardRef}>
          {boardColumns.map((column) => {
            const items = board[column.id]
            const titleId = `approval-column-${column.id}`
            return (
              <section key={column.id} className={`approval-column approval-column--${column.id}`} aria-labelledby={titleId}>
                <div className="approval-column__header">
                  <h2 id={titleId}>{column.title}</h2>
                  <span className="approval-column__count">
                    {items.length}<span className="sr-only">{items.length === 1 ? ' viagem' : ' viagens'}</span>
                  </span>
                </div>
                {items.length === 0 ? <p className="approval-column__empty">{emptyColumnText[column.id]}</p> : (
                  <ul className="approval-column__list">
                    {items.map((trip) => (
                      <li key={trip.id}>
                        <button type="button" className="approval-card" data-trip-id={trip.id} onClick={() => void openDetail(trip)}>
                          <strong>{nameOf(trip.userId)}</strong>
                          <span className="approval-card__meta">Saída de {trip.originCity}</span>
                          <span className="approval-card__meta">{formatPeriod(trip.startDate, trip.endDate)}</span>
                          <span className={columnBadge[column.id].className}>{columnBadge[column.id].label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}

      {openTrip ? (
        <div className="dialog-backdrop">
          <section
            ref={dialogRef}
            className="confirm-dialog approval-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="approval-dialog-title"
            tabIndex={-1}
            onKeyDown={(event) => { if (event.key === 'Escape') closeDetail() }}
          >
            <div className="approval-dialog__header">
              <h2 id="approval-dialog-title">{nameOf(openTrip.userId)}</h2>
              <Button type="button" variant="secondary" onClick={closeDetail}>Fechar</Button>
            </div>
            <p className="approval-dialog__subtitle">Saída de {openTrip.originCity}, {formatPeriod(openTrip.startDate, openTrip.endDate)}</p>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: '8px',
                padding: '10px 14px',
                margin: '12px 0 16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '18px' }} aria-hidden="true">🧾</span>
                <span style={{ fontSize: '13px', color: '#166534', fontWeight: 500 }}>
                  Fotos das notas fiscais e leitura OCR disponíveis:
                </span>
              </div>
              <Link
                to={`/app/admin/aprovacoes/${openTrip.id}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#15803d',
                  backgroundColor: '#ffffff',
                  border: '1px solid #86efac',
                  borderRadius: '6px',
                  textDecoration: 'none',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                  whiteSpace: 'nowrap',
                }}
              >
                Auditoria Completa (S5-10) →
              </Link>
            </div>
            {detail.status === 'loading' ? <div className="panel-state" aria-busy="true"><p role="status">Carregando despesas…</p></div> : null}
            {detail.status === 'error' ? <FeedbackMessage tone="error">{detail.message}</FeedbackMessage> : null}
            {detail.status === 'ready' ? <TripExpensesTable detail={detail.detail} /> : null}
            {dialogError ? <FeedbackMessage tone="error">{dialogError}</FeedbackMessage> : null}
            {detail.status === 'ready' ? (
              <TripDecisionActions
                key={openTrip.id}
                status={openTrip.status}
                availability={decisionAvailability(openTrip, currentUser)}
                sending={deciding.has(openTrip.id)}
                onApprove={() => void decide(openTrip, 'approve')}
                onReject={(reason) => void decide(openTrip, 'reject', reason)}
                onBackToWaiting={() => backToWaiting(openTrip)}
              />
            ) : null}
          </section>
        </div>
      ) : null}
    </AppPageLayout>
  )
}
