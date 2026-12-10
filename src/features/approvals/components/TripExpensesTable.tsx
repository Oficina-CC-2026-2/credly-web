import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { formatCurrency, formatDate } from '../format'
import { expenseRiskBadge, hasRiskSignals, policyConformeLabel } from '../risk'
import type { PolicyStatus, TripDetail, TripExpense } from '../types'
import { ExpenseStatusBadge, RiskSignals } from './RiskSignals'
import '../board-risk.css'

// Colunas da tabela: o total e a linha dos sinais de risco ocupam todas.
const COLUMN_COUNT = 6

const policyBadge: Record<PolicyStatus, { label: string; className: string }> = {
  conforme: { label: 'Conforme', className: 'status-badge' },
  alerta: { label: 'Alerta', className: 'status-badge status-badge--alerta' },
  violacao: { label: 'Fora da política', className: 'status-badge status-badge--violacao' },
}

// Status da leitura da nota (OCR) devolvido pela API.
const ocrBadge: Record<string, { label: string; className: string }> = {
  concluido: { label: 'OCR: Concluído', className: 'status-badge' },
  processando: { label: 'OCR: Processando', className: 'status-badge status-badge--analysis' },
  pendente: { label: 'OCR: Pendente', className: 'status-badge status-badge--pending' },
  falhou: { label: 'OCR: Falhou', className: 'status-badge status-badge--violacao' },
  erro: { label: 'OCR: Erro', className: 'status-badge status-badge--violacao' },
}

type ReadReceiptUrl = (objectKey: string) => Promise<string>

type PreviewState =
  | { status: 'loading' }
  | { status: 'ready'; url: string }
  | { status: 'error' }

type ReceiptPreviewProps = {
  expense: TripExpense
  tripId: string
  readReceiptUrl: ReadReceiptUrl
  onClose: () => void
}

// Foto da nota de uma despesa: a URL de leitura é privada e pedida à API ao abrir.
function ReceiptPreview({ expense, tripId, readReceiptUrl, onClose }: ReceiptPreviewProps) {
  const objectKey = expense.objectKey ?? null
  const [state, setState] = useState<PreviewState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const dialogRef = useRef<HTMLElement>(null)

  useEffect(() => { dialogRef.current?.focus() }, [])
  useEffect(() => {
    if (!objectKey) return
    let active = true
    readReceiptUrl(objectKey)
      .then((url) => { if (active) setState({ status: 'ready', url }) })
      .catch(() => { if (active) setState({ status: 'error' }) })
    return () => { active = false }
  }, [objectKey, readReceiptUrl, attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }

  // O diálogo do detalhe também fecha com Esc: aqui o Esc fecha só a nota.
  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    onClose()
  }

  const titleId = `receipt-preview-title-${expense.id}`
  const auditPath = `/app/admin/aprovacoes/${encodeURIComponent(tripId)}`
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <section
        ref={dialogRef}
        className="confirm-dialog approval-receipt-preview"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="approval-receipt-preview__header">
          <h3 id={titleId}>Nota fiscal: {expense.categoryName}</h3>
          <button type="button" className="approval-expenses__link" onClick={onClose}>Fechar nota</button>
        </div>
        <div className="approval-receipt-preview__body">
          {!objectKey ? <p role="status">A foto desta nota não está disponível aqui. Abra a auditoria da viagem.</p> : null}
          {objectKey && state.status === 'loading' ? <p role="status">Carregando comprovante…</p> : null}
          {objectKey && state.status === 'error' ? (
            <div role="alert">
              <p>Não foi possível abrir a nota.</p>
              <button type="button" className="approval-expenses__link" onClick={retry}>Tentar novamente</button>
            </div>
          ) : null}
          {objectKey && state.status === 'ready' ? (
            /\.pdf$/i.test(objectKey)
              ? <a className="approval-open" href={state.url} target="_blank" rel="noreferrer">Abrir comprovante em PDF <span aria-hidden="true">↗</span></a>
              : <img src={state.url} alt={`Comprovante de ${expense.categoryName}`} onError={() => setState({ status: 'error' })} />
          ) : null}
        </div>
        <div className="approval-receipt-preview__footer">
          <span>{formatCurrency(expense.amount)} · {formatDate(expense.date)}</span>
          <Link className="approval-open" to={auditPath}>Auditoria completa <span aria-hidden="true">↗</span></Link>
        </div>
      </section>
    </div>
  )
}

type TripExpensesTableProps = {
  detail: TripDetail
  readReceiptUrl: ReadReceiptUrl
}

export function TripExpensesTable({ detail, readReceiptUrl }: TripExpensesTableProps) {
  const [previewExpense, setPreviewExpense] = useState<TripExpense | null>(null)
  const triggerRef = useRef<HTMLElement | null>(null)

  if (detail.expenses.length === 0) {
    return <p className="approval-dialog__note">Nenhuma despesa registrada nesta viagem.</p>
  }

  const auditPath = `/app/admin/aprovacoes/${encodeURIComponent(detail.trip.id)}`

  function closePreview() {
    setPreviewExpense(null)
    triggerRef.current?.focus()
  }

  return (
    <>
      <table className="approval-expenses">
        <thead>
          <tr>
            <th scope="col">Data</th>
            <th scope="col">Categoria</th>
            <th scope="col">Política</th>
            <th scope="col">Situação</th>
            <th scope="col">Comprovante / OCR</th>
            <th scope="col" className="approval-expenses__amount">Valor</th>
          </tr>
        </thead>
        <tbody>
          {detail.expenses.map((expense) => {
            const badge = expense.policyStatus ? policyBadge[expense.policyStatus] : null
            const showReasons = expense.policyStatus !== null && expense.policyStatus !== 'conforme' && expense.policyReasons.length > 0
            const hasReceipt = expense.hasReceipt || Boolean(expense.objectKey)
            const ocrInfo = ocrBadge[expense.ocrStatus ?? ''] ?? { label: 'Comprovante anexado', className: 'status-badge' }
            const flagged = hasRiskSignals(expense.risk)
            const riskBadge = expenseRiskBadge(expense.risk)
            // "Conforme" só vale para as regras de política; com risco, não aparece sozinho nem em verde.
            const policyShown = badge && expense.policyStatus === 'conforme' && riskBadge
              ? { label: policyConformeLabel(expense.risk, badge.label), className: 'status-badge status-badge--alerta' }
              : badge
            return (
              <Fragment key={expense.id}>
                <tr className={flagged ? 'approval-expenses__row--flagged' : undefined}>
                  <td>{formatDate(expense.date)}</td>
                  <td>{expense.categoryName}</td>
                  <td>
                    {policyShown ? <span className={policyShown.className}>{policyShown.label}</span> : 'Sem avaliação'}
                    {showReasons ? (
                      <ul className="approval-expenses__reasons">
                        {expense.policyReasons.map((reason) => <li key={reason}>{reason}</li>)}
                      </ul>
                    ) : null}
                  </td>
                  <td>
                    {expense.status ? <ExpenseStatusBadge status={expense.status} /> : <span className="approval-expenses__none">Não informada</span>}
                    {riskBadge ? <span className="status-badge status-badge--violacao approval-expenses__risk-flag">{riskBadge}</span> : null}
                  </td>
                  <td>
                    {hasReceipt ? (
                      <div className="approval-expenses__receipt">
                        <span className={ocrInfo.className}>{ocrInfo.label}</span>
                        <div className="approval-expenses__links">
                          <button
                            type="button"
                            className="approval-expenses__link"
                            aria-label={`Ver nota de ${expense.categoryName} em ${formatDate(expense.date)}`}
                            onClick={(event) => { triggerRef.current = event.currentTarget; setPreviewExpense(expense) }}
                          >
                            Ver nota
                          </button>
                          <span aria-hidden="true">•</span>
                          <Link
                            className="approval-expenses__link"
                            to={auditPath}
                            aria-label={`Auditoria da nota de ${expense.categoryName} em ${formatDate(expense.date)}`}
                            title="Abrir página completa com detalhes do OCR"
                          >
                            Auditoria <span aria-hidden="true">↗</span>
                          </Link>
                        </div>
                      </div>
                    ) : (
                      <span className="approval-expenses__none">Sem nota</span>
                    )}
                  </td>
                  <td className="approval-expenses__amount">{formatCurrency(expense.amount)}</td>
                </tr>
                {flagged ? (
                  <tr className="approval-expenses__risk-row">
                    <td colSpan={COLUMN_COUNT}>
                      <RiskSignals risk={expense.risk} label={`${expense.categoryName} em ${formatDate(expense.date)}`} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={COLUMN_COUNT - 1}>Total</td>
            <td className="approval-expenses__amount">{formatCurrency(detail.total)}</td>
          </tr>
        </tfoot>
      </table>

      {previewExpense ? (
        <ReceiptPreview
          key={previewExpense.id}
          expense={previewExpense}
          tripId={detail.trip.id}
          readReceiptUrl={readReceiptUrl}
          onClose={closePreview}
        />
      ) : null}
    </>
  )
}
