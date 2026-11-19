import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { useAuth } from '../../auth/use-auth'
import { formatCurrency, formatDate, formatDuration, formatMonth } from '../../approvals/format'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { ForecastPanel } from '../components/ForecastPanel'
import { toDashboardView } from '../dashboard-view'
import { analyticsService, type AnalyticsService } from '../services/analytics-service'
import type { ManagerDashboardData } from '../types'
import '../../approvals/approvals.css'
import '../analytics.css'

// Quantas viagens a fila mostra; o contador do painel traz o total.
const QUEUE_LIMIT = 10

type ManagerDashboardPageProps = { service?: AnalyticsService }

type BarRow = { key: string; label: string; detail?: string; amount: string }

// Barras de valor como tabela: leitores de tela leem os mesmos números do gráfico.
function SpendingBars({ rows, caption, heading, empty }: { rows: BarRow[]; caption: string; heading: string; empty: string }) {
  if (!rows.length) return <p className="approval-empty">{empty}</p>
  const max = Math.max(1, ...rows.map((row) => Number(row.amount)))
  return (
    <table className="approval-chart-table">
      <caption className="sr-only">{caption}</caption>
      <thead><tr><th scope="col">{heading}</th><th scope="col">Valor</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.label}{row.detail && <small className="analytics-detail">{row.detail}</small>}</th>
            <td>
              <strong>{formatCurrency(row.amount)}</strong>
              <span className="approval-chart-track" aria-hidden="true"><span style={{ width: `${Number(row.amount) / max * 100}%` }} /></span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const expenses = (count: number | null) => (count == null ? undefined : `${count} ${count === 1 ? 'despesa' : 'despesas'}`)

// Gestor (admin e financeiro): gastos, fila de aprovação e previsão num painel só.
// Só o admin decide e recalcula a previsão (a API devolve 403 para os demais);
// o financeiro apenas lê o painel, sem atalhos de revisão nem o botão de recálculo.
export function ManagerDashboardPage({ service = analyticsService }: ManagerDashboardPageProps) {
  const { user, tenant } = useAuth()
  const canDecide = user?.role === 'admin'
  const canRecalculate = user?.role === 'admin'
  const tenantId = user?.tenantId
  const [data, setData] = useState<ManagerDashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [recalculating, setRecalculating] = useState(false)
  const [recalcError, setRecalcError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [query, setQuery] = useState({ from: '', to: '', attempt: 0 })
  const invalid = Boolean(start && end && start > end)
  const customPeriod = Boolean(query.from || query.to)

  // O estado inicial já é "carregando"; o efeito só altera estado quando a resposta chega.
  useEffect(() => {
    let active = true
    service.getDashboard({ from: query.from, to: query.to }, tenantId)
      .then((value) => { if (active) { setData(value); setError('') } })
      .catch((failure: unknown) => { if (active) { setData(null); setError(userFacingError(failure)) } })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [service, tenantId, query])

  function load(from: string, to: string) {
    setLoading(true)
    setError('')
    setFeedback('')
    setQuery((current) => ({ from, to, attempt: current.attempt + 1 }))
  }

  function apply() {
    if (invalid || loading) return
    load(start, end)
  }

  function clearPeriod() {
    setStart('')
    setEnd('')
    load('', '')
  }

  async function recalculate() {
    setRecalculating(true)
    setRecalcError('')
    setFeedback('')
    try {
      const updated = await service.recalculateForecasts(tenantId)
      // A resposta do recálculo é da janela móvel; num período escolhido, recarrega o período.
      if (customPeriod) load(query.from, query.to)
      else setData(updated)
      setFeedback('Previsão por categoria recalculada com média móvel ponderada.')
    } catch (failure) {
      setRecalcError(userFacingError(failure))
    } finally {
      setRecalculating(false)
    }
  }

  const view = useMemo(() => (data ? toDashboardView(data) : null), [data])
  const average = view?.averageApprovalSeconds
  const queue = view?.pendingTrips.slice(0, QUEUE_LIMIT) ?? []
  const approvalMonths = view?.approvalByMonth.filter((item) => item.decided_trips > 0) ?? []

  return (
    <AppPageLayout
      eyebrow="Dashboard do gestor"
      title="Gastos do seu time"
      description="Acompanhe os gastos por categoria e por mês, as solicitações que precisam da sua atenção e a previsão dos próximos meses."
      actions={<>
        {canDecide && <Link className="approval-open" to="/app/admin/aprovacoes">Ir para aprovações →</Link>}
        {canRecalculate && <Button type="button" variant="secondary" loading={recalculating} onClick={() => void recalculate()}>Recalcular previsão</Button>}
      </>}
    >
      {data?.usingDemoFallback && (
        <aside className="demo-mode-notice" aria-label="Modo de demonstração">
          Exibindo dados de demonstração do tenant <strong>{tenant?.name || data.tenant_id}</strong>.
        </aside>
      )}
      {/* Sem suporte a type="month" (ex.: Safari desktop) o campo vira texto; pattern guia o formato. */}
      <form className="approval-toolbar" onSubmit={(event) => { event.preventDefault(); apply() }}>
        <label>Do mês<input type="month" placeholder="AAAA-MM" pattern="\d{4}-\d{2}" value={start} max={end || undefined} onChange={(event) => setStart(event.target.value)} /></label>
        <label>Até o mês<input type="month" placeholder="AAAA-MM" pattern="\d{4}-\d{2}" value={end} min={start || undefined} onChange={(event) => setEnd(event.target.value)} /></label>
        {customPeriod && <button type="button" className="approval-text-button" onClick={clearPeriod}>Voltar aos últimos 6 meses</button>}
        <Button type="submit" variant="secondary" disabled={invalid} aria-disabled={loading}>Atualizar dados</Button>
      </form>
      {invalid && <p role="alert" className="approval-error">O mês final deve ser igual ou posterior ao inicial.</p>}
      {recalcError && <p role="alert" className="approval-error">{recalcError}</p>}
      {feedback && <p role="status" className="approval-success">{feedback}</p>}

      {loading && !view ? <p role="status" className="approval-empty">Consolidando os gastos do seu time…</p> : error ? (
        <div role="alert" className="approval-error"><p>{error}</p><Button onClick={() => load(query.from, query.to)}>Tentar novamente</Button></div>
      ) : data && view && <>
        {view.period && <p className="approval-period" role="status">Período: {formatMonth(view.period.start)} a {formatMonth(view.period.end)}{loading ? ' · atualizando…' : ''}</p>}
        <div className="approval-metrics">
          <div>
            <span>Gastos no período</span>
            <strong>{formatCurrency(view.amount)}</strong>
            <small>
              {view.expenseCount == null ? '' : `${view.expenseCount} despesas · `}
              {customPeriod ? 'sem despesas ou viagens rejeitadas' : 'só viagens aprovadas'}
            </small>
          </div>
          <div>
            <span>Aguardando aprovação</span>
            <strong>{view.pendingCount}</strong>
            <small>{view.pendingAmount == null ? 'Viagens encerradas pendentes de revisão' : `${formatCurrency(view.pendingAmount)} na fila atual · todos os períodos`}</small>
          </div>
          <div>
            <span>Tempo médio de aprovação</span>
            <strong>{average == null ? '—' : formatDuration(average)}</strong>
            <small>
              {view.decidedTrips
                ? `Do envio à decisão · ${view.decidedTrips} ${customPeriod ? 'viagens decididas no período' : 'viagens aprovadas'}`
                : `Nenhuma viagem ${customPeriod ? 'decidida no período' : 'aprovada'}.`}
            </small>
          </div>
          {view.nextMonthForecast != null && (
            <div>
              <span>Previsão do próximo mês</span>
              <strong>{formatCurrency(view.nextMonthForecast)}</strong>
              <small>Soma da previsão de todas as categorias</small>
            </div>
          )}
        </div>

        {view.forecastByCategory.length ? <ForecastPanel data={data} view={view} /> : (
          <p className="approval-note" role="status">
            {customPeriod
              ? 'A previsão usa os últimos 6 meses e não acompanha o período escolhido. Use "Voltar aos últimos 6 meses" para vê-la.'
              : 'Ainda não há previsão: nenhuma categoria com gastos aprovados nos últimos 6 meses.'}
          </p>
        )}

        <div className="approval-dashboard-grid">
          <section className="approval-chart">
            <h2>Gastos por categoria</h2>
            <p>Distribuição das despesas no período selecionado.</p>
            <SpendingBars
              caption="Gastos por categoria" heading="Categoria" empty="Nenhuma despesa neste período."
              rows={view.categories.map((item) => ({
                key: item.id,
                label: item.label,
                detail: [`${item.share.toLocaleString('pt-BR')}% do total`, expenses(item.expenseCount)].filter(Boolean).join(' · '),
                amount: item.amount,
              }))}
            />
          </section>
          <section className="approval-chart">
            <h2>Gastos por mês</h2>
            <p>Valores agrupados pela data de cada despesa.</p>
            <SpendingBars
              caption="Gastos por mês" heading="Mês" empty="Nenhuma despesa neste período."
              rows={view.months.map((item) => ({ key: item.month, label: formatMonth(item.month), detail: expenses(item.expenseCount), amount: item.amount }))}
            />
          </section>
        </div>

        {approvalMonths.length > 0 && (
          <section className="approval-chart analytics-section" aria-labelledby="approval-by-month">
            <h2 id="approval-by-month">Tempo de aprovação por mês</h2>
            <p>Do envio à decisão, pelo mês em que a viagem foi decidida.</p>
            <table className="analytics-table">
              <thead><tr><th scope="col">Mês</th><th scope="col">Tempo médio</th><th scope="col">Viagens decididas</th></tr></thead>
              <tbody>
                {approvalMonths.map((item) => (
                  <tr key={item.month}>
                    <th scope="row">{formatMonth(item.month)}</th>
                    <td>{item.average_seconds == null ? '—' : formatDuration(item.average_seconds)}</td>
                    <td>{item.decided_trips}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="approval-chart approval-queue" aria-labelledby="oldest-pending">
          <h2 id="oldest-pending">Há mais tempo na fila</h2>
          <p>Viagens aguardando aprovação, das mais antigas para as mais recentes.</p>
          {queue.length ? <ul>{queue.map((trip) => (
            <li key={trip.id}>
              <div>
                <strong>{trip.userName}</strong>
                <span>{[trip.originCity, trip.endDate ? `encerrada em ${formatDate(trip.endDate)}` : null, expenses(trip.expenseCount)].filter(Boolean).join(' · ')}</span>
              </div>
              <div>
                <strong>{formatCurrency(trip.amount)}</strong>
                <span>{trip.waitingSeconds == null ? 'Envio sem data registrada' : `Aguardando há ${formatDuration(trip.waitingSeconds)}`}</span>
              </div>
              {canDecide && <Link className="approval-open" to={`/app/admin/aprovacoes/${trip.id}`} aria-label={`Revisar viagem de ${trip.userName}`}>Revisar →</Link>}
            </li>
          ))}</ul> : <p className="approval-empty">Nenhuma viagem aguardando aprovação.</p>}
          {view.pendingCount > queue.length && queue.length > 0 && <p>Mostrando as {queue.length} mais antigas de {view.pendingCount}.</p>}
        </section>
      </>}
    </AppPageLayout>
  )
}
