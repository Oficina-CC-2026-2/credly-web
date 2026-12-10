import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { formatCurrency, formatInstant } from '../../approvals/format'
import { ApiError } from '../../auth/services/auth-errors'
import { useAuth } from '../../auth/use-auth'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { BatchDetailDialog, type BatchNotice } from '../components/BatchDetailDialog'
import { batchStatusLabels } from '../components/batch-labels'
import { BatchStatusBadge } from '../components/BatchStatusBadge'
import { MarkFailedDialog } from '../components/MarkFailedDialog'
import { MarkPaidDialog } from '../components/MarkPaidDialog'
import { paymentService, type MarkPaidInput, type PaymentService } from '../payment-service'
import { canOperatePayments } from '../permissions'
import { batchStatusFilters, type BatchStatusFilter, type Page, type PaymentBatch } from '../types'
import '../payments.css'

const PAGE_SIZE = 20

type StatusFilter = BatchStatusFilter | ''
type PaymentBatchesService = Pick<PaymentService, 'listBatches' | 'getBatch' | 'markPaid' | 'markFailed'>
type BatchAction = { kind: 'paid' | 'failed'; batch: PaymentBatch }

// Histórico de lotes de pagamento (mais recentes primeiro). `?lote=ID` abre o detalhe de um lote.
// O financeiro registra o pagamento ou a falha de um lote que aguarda; o admin só lê.
export function PaymentBatchesPage({ service = paymentService }: { service?: PaymentBatchesService }) {
  const { role } = useAuth()
  const canOperate = canOperatePayments(role)
  const [searchParams, setSearchParams] = useSearchParams()
  const loteId = searchParams.get('lote')

  const [status, setStatus] = useState<StatusFilter>('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Page<PaymentBatch> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<PaymentBatch | null>(null)
  const [detailError, setDetailError] = useState<{ id: string; message: string } | null>(null)
  const [action, setAction] = useState<BatchAction | null>(null)
  const [notice, setNotice] = useState<BatchNotice | null>(null)
  const listRequestRef = useRef(0)
  const detailRequestRef = useRef(0)

  const loadList = useCallback(async () => {
    const requestId = ++listRequestRef.current
    setLoading(true)
    setError('')
    try {
      const next = await service.listBatches({ ...(status ? { status } : {}), page, pageSize: PAGE_SIZE })
      if (requestId === listRequestRef.current) setData(next)
    } catch (reason) {
      if (requestId === listRequestRef.current) {
        setData(null)
        setError(userFacingError(reason))
      }
    } finally {
      if (requestId === listRequestRef.current) setLoading(false)
    }
  }, [page, service, status])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void loadList() }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [loadList])

  const loadDetail = useCallback(async (id: string) => {
    const requestId = ++detailRequestRef.current
    setDetailError(null)
    try {
      const batch = await service.getBatch(id)
      if (requestId === detailRequestRef.current) setDetail(batch)
    } catch (reason) {
      if (requestId === detailRequestRef.current) setDetailError({ id, message: userFacingError(reason) })
    }
  }, [service])

  useEffect(() => {
    if (!loteId) return undefined
    const timer = globalThis.setTimeout(() => { void loadDetail(loteId) }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [loteId, loadDetail])

  // O detalhe aberto é sempre o do `?lote=` da URL; dados de outro lote não aparecem.
  const shownDetail = detail && detail.id === loteId ? detail : null
  const shownError = detailError && detailError.id === loteId ? detailError.message : ''

  function openBatch(batch: PaymentBatch) {
    setNotice(null)
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.set('lote', batch.id)
      return next
    })
  }

  function closeDetail() {
    setAction(null)
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.delete('lote')
      return next
    }, { replace: true })
  }

  function changeStatus(next: StatusFilter) {
    setStatus(next)
    setPage(1)
  }

  // 409: o lote já foi finalizado (por outra pessoa ou em outra aba). Mostra a mensagem da API e
  // recarrega a lista e o detalhe para o estado real.
  function lotFinalized(batch: PaymentBatch, reason: ApiError) {
    setAction(null)
    setNotice({ tone: 'error', text: reason.message })
    void loadList()
    void loadDetail(batch.id)
  }

  async function confirmPaid(batch: PaymentBatch, input: MarkPaidInput) {
    try {
      const updated = await service.markPaid(batch.id, input)
      setDetail(updated)
      setAction(null)
      setNotice({ tone: 'success', text: 'Pagamento registrado. As viagens do lote constam como pagas e os colaboradores foram avisados.' })
      void loadList()
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) { lotFinalized(batch, reason); return }
      throw reason
    }
  }

  async function confirmFailed(batch: PaymentBatch, text: string) {
    try {
      const updated = await service.markFailed(batch.id, text)
      setDetail(updated)
      setAction(null)
      setNotice({ tone: 'success', text: 'Falha registrada. As viagens do lote podem entrar em um novo lote e os colaboradores foram avisados.' })
      void loadList()
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) { lotFinalized(batch, reason); return }
      throw reason
    }
  }

  const items = data?.items ?? []
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <AppPageLayout
      eyebrow={canOperate ? 'Financeiro' : 'Gestão'}
      title="Lotes de pagamento"
      description="Histórico dos lotes, dos mais recentes para os mais antigos. Abra um lote para ver as viagens e o registro do pagamento."
      actions={<Button type="button" variant="secondary" onClick={() => { if (!loading) void loadList() }} aria-disabled={loading}>Atualizar</Button>}
    >
      <FeedbackMessage tone="error">{error}</FeedbackMessage>
      {notice && !loteId ? <FeedbackMessage tone={notice.tone}>{notice.text}</FeedbackMessage> : null}

      <section className="settings-card" aria-labelledby="payment-batches-title">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Histórico</p>
            <h2 id="payment-batches-title">Lotes{data ? ` (${data.total})` : ''}</h2>
          </div>
        </div>

        {!canOperate ? <p className="payments-note">Somente leitura: quem cria lote e registra o pagamento é o financeiro.</p> : null}

        <div className="payments-filter">
          <div className="field-group">
            <label htmlFor="batches-status">Situação do lote</label>
            <select id="batches-status" value={status} onChange={(event) => changeStatus(event.target.value as StatusFilter)}>
              <option value="">Todos</option>
              {batchStatusFilters.map((item) => <option key={item} value={item}>{batchStatusLabels[item]}</option>)}
            </select>
          </div>
        </div>

        {loading && !data ? (
          <div className="panel-state" aria-busy="true"><p role="status">Carregando os lotes…</p></div>
        ) : data && items.length === 0 ? (
          <div className="empty-state" role="status">
            <strong>{status ? 'Nenhum lote com essa situação' : 'Nenhum lote de pagamento'}</strong>
            <p>{status ? 'Escolha outra situação para ver mais lotes.' : 'Os lotes criados na fila de pagamentos aparecem aqui.'}</p>
          </div>
        ) : data ? (
          <div className="rule-table-wrapper">
            <table className="rule-table payments-table" aria-busy={loading}>
              <caption className="sr-only">Lotes de pagamento, dos mais recentes para os mais antigos</caption>
              <thead>
                <tr>
                  <th scope="col">Criado em</th>
                  <th scope="col" className="payments-amount">Viagens</th>
                  <th scope="col" className="payments-amount">Total</th>
                  <th scope="col">Situação</th>
                  <th scope="col"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((batch) => (
                  <tr key={batch.id}>
                    <td>
                      {formatInstant(batch.createdAt)}
                      <small className="payments-meta">Por {batch.createdByName ?? '—'}</small>
                    </td>
                    <td className="payments-amount">{batch.trips.length}</td>
                    <td className="payments-amount">{formatCurrency(batch.total)}</td>
                    <td>
                      <BatchStatusBadge status={batch.status} />
                      {batch.status === 'paga' ? (
                        <>
                          {batch.paymentReference ? <small className="payments-meta">Referência: {batch.paymentReference}</small> : null}
                          {batch.paidAt ? <small className="payments-meta">Pago em {formatInstant(batch.paidAt)}</small> : null}
                        </>
                      ) : null}
                      {batch.status === 'falhou' && batch.failureReason ? (
                        <small className="payments-meta">Motivo: {batch.failureReason}</small>
                      ) : null}
                    </td>
                    <td>
                      <Button
                        type="button"
                        variant="secondary"
                        className="payments-open"
                        aria-label={`Ver lote criado em ${formatInstant(batch.createdAt)}`}
                        onClick={() => openBatch(batch)}
                      >
                        Ver lote
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {data && data.total > PAGE_SIZE ? (
          <nav className="notification-pager" aria-label="Paginação dos lotes">
            <Button type="button" variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Anterior</Button>
            <span aria-live="polite">Página {page} de {totalPages}</span>
            <Button type="button" variant="secondary" disabled={page >= totalPages || loading} onClick={() => setPage((current) => current + 1)}>Próxima</Button>
          </nav>
        ) : null}
      </section>

      {loteId ? (
        <BatchDetailDialog
          batch={shownDetail}
          error={shownError}
          notice={notice}
          canOperate={canOperate}
          onMarkPaid={() => { if (shownDetail) { setNotice(null); setAction({ kind: 'paid', batch: shownDetail }) } }}
          onMarkFailed={() => { if (shownDetail) { setNotice(null); setAction({ kind: 'failed', batch: shownDetail }) } }}
          onClose={closeDetail}
        />
      ) : null}

      {action?.kind === 'paid' ? (
        <MarkPaidDialog batch={action.batch} onConfirm={(input) => confirmPaid(action.batch, input)} onClose={() => setAction(null)} />
      ) : null}
      {action?.kind === 'failed' ? (
        <MarkFailedDialog batch={action.batch} onConfirm={(text) => confirmFailed(action.batch, text)} onClose={() => setAction(null)} />
      ) : null}
    </AppPageLayout>
  )
}
