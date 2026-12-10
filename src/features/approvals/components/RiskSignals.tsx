import { Link } from 'react-router-dom'
import { expenseStatus, formatCurrency, formatDate, formatInstant } from '../format'
import { describeAlert, formatAccessKey, formatIssuerCnpj, severityLabels, sortAlerts } from '../risk'
import type { ExpenseRisk, ExpenseValues } from '../types'
import './risk-signals.css'

const sameAmount = (a: string, b: string) => Number(a) === Number(b)

function changedFields(before: ExpenseValues, after: ExpenseValues) {
  return {
    amount: !sameAmount(before.amount, after.amount),
    category: (before.categoryName ?? '') !== (after.categoryName ?? ''),
    date: before.date !== after.date,
  }
}

const sourceLabel = { ocr: 'Leitura da imagem (OCR)', sefaz: 'Consulta à SEFAZ (NFC-e)' } as const

function confidenceText(confidence: number | null) {
  if (confidence === null) return 'Não informada'
  return `${Math.round(Math.min(Math.max(confidence, 0), 1) * 100)}%`
}

type RiskSignalsProps = {
  // Bloco `antifraud` da despesa já no formato do painel. null/undefined (colaborador, servidor
  // antigo): nada é mostrado.
  risk: ExpenseRisk | null | undefined
  // Rótulo da despesa para leitores de tela quando há várias na página.
  label?: string
}

// Sinais de risco de uma despesa para o aprovador: alertas com texto claro, dados lidos na nota
// (CNPJ, confiança) e, se o colaborador corrigiu, o antes e depois com quem e quando.
export function RiskSignals({ risk, label }: RiskSignalsProps) {
  if (!risk) return null
  const alerts = sortAlerts(risk.alerts)
  const clean = alerts.length === 0 && risk.corrections.length === 0

  return (
    <section className="risk-signals" aria-label={label ? `Sinais de risco: ${label}` : 'Sinais de risco'}>
      <div className="risk-signals__summary">
        {risk.requiresReview ? <span className="status-badge status-badge--alerta">Aguardando sua decisão</span> : null}
        {clean ? <span className="status-badge">Sem sinais de risco</span> : null}
      </div>

      {alerts.length > 0 ? (
        <ul className="risk-alerts" aria-label="Alertas de risco">
          {alerts.map((alert, index) => {
            const view = describeAlert(alert)
            return (
              <li key={`${alert.code}-${index}`} className={`risk-alert risk-alert--${view.severity}`} data-alert-code={alert.code}>
                <p className="risk-alert__title">
                  <span className="risk-alert__severity">{severityLabels[view.severity]}</span>
                  {view.title}
                </p>
                {view.hint ? <p className="risk-alert__hint">{view.hint}</p> : null}
                {view.facts.length > 0 ? (
                  <dl className="risk-alert__facts">
                    {view.facts.map((fact) => (
                      <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
                    ))}
                  </dl>
                ) : null}
                {view.matches.length > 0 ? (
                  <ul className="risk-alert__matches" aria-label="Outras despesas com o mesmo registro">
                    {view.matches.map((match) => (
                      <li key={match.expenseId}>
                        <Link to={`/app/admin/aprovacoes/${encodeURIComponent(match.tripId)}`}>
                          Despesa de {match.amount} em {match.date}<span className="sr-only"> (abre a viagem dela)</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}

      {risk.ocr ? (
        <dl className="risk-ocr" aria-label="Leitura da nota">
          <div><dt>Fonte da leitura</dt><dd>{risk.ocr.source ? sourceLabel[risk.ocr.source] : 'Não informada'}</dd></div>
          <div><dt>Confiança da leitura</dt><dd>{confidenceText(risk.ocr.confidence)}</dd></div>
          <div><dt>CNPJ do emitente</dt><dd>{risk.ocr.issuerCnpj ? formatIssuerCnpj(risk.ocr.issuerCnpj) : 'Não identificado'}</dd></div>
          <div><dt>Valor lido</dt><dd>{risk.ocr.amount ? formatCurrency(risk.ocr.amount) : 'Não identificado'}</dd></div>
          <div><dt>Data lida</dt><dd>{risk.ocr.date ? formatDate(risk.ocr.date) : 'Não identificada'}</dd></div>
          <div><dt>Categoria sugerida</dt><dd>{risk.ocr.categoryName ?? 'Não identificada'}</dd></div>
          {risk.ocr.nfceAccessKey ? <div className="risk-ocr__wide"><dt>Chave de acesso da NFC-e</dt><dd>{formatAccessKey(risk.ocr.nfceAccessKey)}</dd></div> : null}
        </dl>
      ) : (
        <p className="risk-signals__note">A leitura da nota ainda não retornou dados.</p>
      )}

      {risk.corrections.length > 0 ? (
        <div className="risk-corrections">
          <p className="risk-corrections__title">
            {risk.corrections.length === 1 ? 'Correção do colaborador' : `Correções do colaborador (${risk.corrections.length})`}
          </p>
          {risk.corrections.map((correction, index) => {
            const changed = changedFields(correction.before, correction.after)
            const tag = <span className="risk-diff__tag">alterado</span>
            return (
              <div key={`${correction.correctedAt}-${index}`} className="risk-correction">
                <p className="risk-correction__who">
                  Corrigida por <strong>{correction.correctedBy.name}</strong> em {formatInstant(correction.correctedAt)}
                </p>
                <table className="risk-diff">
                  <caption className="sr-only">Valores antes e depois da correção feita por {correction.correctedBy.name}</caption>
                  <thead>
                    <tr><th scope="col">Campo</th><th scope="col">Antes</th><th scope="col">Depois</th></tr>
                  </thead>
                  <tbody>
                    <tr className={changed.amount ? 'risk-diff__row--changed' : undefined}>
                      <th scope="row">Valor</th>
                      <td>{formatCurrency(correction.before.amount)}</td>
                      <td>{formatCurrency(correction.after.amount)}{changed.amount ? tag : null}</td>
                    </tr>
                    <tr className={changed.category ? 'risk-diff__row--changed' : undefined}>
                      <th scope="row">Categoria</th>
                      <td>{correction.before.categoryName ?? 'Sem categoria'}</td>
                      <td>{correction.after.categoryName ?? 'Sem categoria'}{changed.category ? tag : null}</td>
                    </tr>
                    <tr className={changed.date ? 'risk-diff__row--changed' : undefined}>
                      <th scope="row">Data</th>
                      <td>{formatDate(correction.before.date)}</td>
                      <td>{formatDate(correction.after.date)}{changed.date ? tag : null}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}

// Selo curto da situação da despesa para listas e tabelas.
export function ExpenseStatusBadge({ status }: { status: string | null | undefined }) {
  const info = expenseStatus(status)
  return <span className={info.className}>{info.label}</span>
}
