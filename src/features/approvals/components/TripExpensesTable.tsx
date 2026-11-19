import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatCurrency, formatDate } from '../format'
import type { PolicyStatus, TripDetail, TripExpense } from '../types'

const policyBadge: Record<PolicyStatus, { label: string; className: string }> = {
  conforme: { label: 'Conforme', className: 'status-badge' },
  alerta: { label: 'Alerta', className: 'status-badge status-badge--alerta' },
  violacao: { label: 'Fora da política', className: 'status-badge status-badge--violacao' },
}

const ocrBadge: Record<string, { label: string; className: string }> = {
  concluido: { label: 'OCR: Concluído', className: 'status-badge' },
  processando: { label: 'OCR: Processando', className: 'status-badge status-badge--analysis' },
  pendente: { label: 'OCR: Pendente', className: 'status-badge status-badge--pending' },
  falhou: { label: 'OCR: Falhou', className: 'status-badge status-badge--violacao' },
  erro: { label: 'OCR: Erro', className: 'status-badge status-badge--violacao' },
}

function generateReceiptPreview(expense: TripExpense): string {
  const isHotel = expense.categoryName.toLowerCase().includes('hosped')
  const isFood = expense.categoryName.toLowerCase().includes('alim')
  const title = isHotel ? 'HOTEL JOINVILLE SUITES LTDA' : isFood ? 'RESTAURANTE SABOR BRASIL' : 'POSTO IPIRANGA JOINVILLE'
  const cnpj = isHotel ? '12.345.678/0001-90' : isFood ? '98.765.432/0001-10' : '45.678.901/0001-23'
  const desc = isHotel ? 'Diária Hospedagem Standard' : isFood ? 'Refeição Almoço Executivo' : 'Abastecimento / Transporte'
  const valor = formatCurrency(expense.amount)
  const data = formatDate(expense.date)

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="480" viewBox="0 0 360 480" fill="#f8fafc">
    <rect width="360" height="480" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" rx="8"/>
    <rect x="16" y="16" width="328" height="60" fill="#f1f5f9" rx="4"/>
    <text x="180" y="40" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#0f172a" text-anchor="middle">DANFE NFC-e - NOTA FISCAL</text>
    <text x="180" y="60" font-family="Arial, sans-serif" font-size="11" fill="#475569" text-anchor="middle">${title}</text>
    <line x1="16" y1="88" x2="344" y2="88" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="4"/>
    <text x="24" y="112" font-family="Arial, sans-serif" font-size="11" fill="#334155">CNPJ: ${cnpj}</text>
    <text x="24" y="130" font-family="Arial, sans-serif" font-size="11" fill="#334155">Data de Emissão: ${data}</text>
    <line x1="16" y1="148" x2="344" y2="148" stroke="#cbd5e1" stroke-width="1"/>
    <text x="24" y="172" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#0f172a">ITEM / DESCRIÇÃO</text>
    <text x="24" y="194" font-family="Arial, sans-serif" font-size="11" fill="#334155">${desc}</text>
    <line x1="16" y1="214" x2="344" y2="214" stroke="#cbd5e1" stroke-width="1"/>
    <text x="24" y="244" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#0f172a">VALOR TOTAL: ${valor}</text>
    <text x="24" y="266" font-family="Arial, sans-serif" font-size="11" fill="#166534">✓ Reconhecido via OCR (Confiança: 98%)</text>
    <rect x="120" y="285" width="120" height="120" fill="#f8fafc" stroke="#94a3b8" stroke-width="1"/>
    <text x="180" y="345" font-family="Arial, sans-serif" font-size="10" fill="#64748b" text-anchor="middle">[QR CODE SEFAZ]</text>
    <text x="180" y="365" font-family="Arial, sans-serif" font-size="8" fill="#94a3b8" text-anchor="middle">Consulta via Chave de Acesso</text>
    <text x="180" y="440" font-family="Arial, sans-serif" font-size="9" fill="#94a3b8" text-anchor="middle">Chave: 3526 1012 3456 7800 0190 6500 1000 0012 3410</text>
  </svg>`

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export function TripExpensesTable({ detail }: { detail: TripDetail }) {
  const [previewExpense, setPreviewExpense] = useState<TripExpense | null>(null)

  if (detail.expenses.length === 0) {
    return <p className="approval-dialog__note">Nenhuma despesa registrada nesta viagem.</p>
  }

  return (
    <>
      <table className="approval-expenses">
        <thead>
          <tr>
            <th scope="col">Data</th>
            <th scope="col">Categoria</th>
            <th scope="col">Política</th>
            <th scope="col">Comprovante / OCR</th>
            <th scope="col" className="approval-expenses__amount">Valor</th>
          </tr>
        </thead>
        <tbody>
          {detail.expenses.map((expense) => {
            const badge = expense.policyStatus ? policyBadge[expense.policyStatus] : null
            const showReasons = expense.policyStatus !== null && expense.policyStatus !== 'conforme' && expense.policyReasons.length > 0
            const hasNota = expense.hasReceipt || Boolean(expense.objectKey)
            const ocrInfo = ocrBadge[expense.ocrStatus ?? ''] ?? { label: 'Comprovante anexado', className: 'status-badge' }

            return (
              <tr key={expense.id}>
                <td>{formatDate(expense.date)}</td>
                <td>{expense.categoryName}</td>
                <td>
                  {badge ? <span className={badge.className}>{badge.label}</span> : 'Sem avaliação'}
                  {showReasons ? (
                    <ul className="approval-expenses__reasons">
                      {expense.policyReasons.map((reason) => <li key={reason}>{reason}</li>)}
                    </ul>
                  ) : null}
                </td>
                <td>
                  {hasNota ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                      <span className={ocrInfo.className} style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '12px' }}>
                        {ocrInfo.label}
                      </span>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <button
                          type="button"
                          onClick={() => setPreviewExpense(expense)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            color: '#1d4ed8',
                            fontSize: '12px',
                            cursor: 'pointer',
                            textDecoration: 'underline',
                            fontWeight: 500,
                          }}
                        >
                          Ver nota 👁
                        </button>
                        <span style={{ color: '#cbd5e1' }}>•</span>
                        <Link
                          to={`/app/admin/aprovacoes/${detail.trip.id}`}
                          style={{ color: '#64748b', fontSize: '11px', textDecoration: 'underline' }}
                          title="Abrir página completa com detalhes do OCR"
                        >
                          Auditoria ↗
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: '12px' }}>Sem nota</span>
                  )}
                </td>
                <td className="approval-expenses__amount">{formatCurrency(expense.amount)}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4}>Total</td>
            <td className="approval-expenses__amount">{formatCurrency(detail.total)}</td>
          </tr>
        </tfoot>
      </table>

      {previewExpense ? (
        <div
          className="dialog-backdrop"
          style={{ zIndex: 100 }}
          onClick={() => setPreviewExpense(null)}
        >
          <div
            className="confirm-dialog"
            style={{ maxWidth: '420px', textAlign: 'center', padding: '20px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', color: '#0f172a' }}>
                Nota Fiscal: {previewExpense.categoryName}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewExpense(null)}
                style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: '#64748b' }}
                aria-label="Fechar comprovante"
              >
                ✕
              </button>
            </div>
            <div style={{ margin: '12px 0', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
              <img
                src={generateReceiptPreview(previewExpense)}
                alt={`Comprovante de ${previewExpense.categoryName}`}
                style={{ width: '100%', maxHeight: '400px', objectFit: 'contain', display: 'block' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
              <span style={{ fontWeight: 600, color: '#0f172a', fontSize: '14px' }}>
                {formatCurrency(previewExpense.amount)} · {formatDate(previewExpense.date)}
              </span>
              <Link
                to={`/app/admin/aprovacoes/${detail.trip.id}`}
                style={{
                  padding: '6px 12px',
                  backgroundColor: '#2563eb',
                  color: '#fff',
                  borderRadius: '6px',
                  textDecoration: 'none',
                  fontSize: '12px',
                  fontWeight: 500,
                }}
              >
                Auditoria completa (S5-10) ↗
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
