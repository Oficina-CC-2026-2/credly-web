import { useEffect, useMemo, useState } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { useAuth } from '../../auth/use-auth'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import {
  analyticsService,
  type AnalyticsService,
} from '../services/analytics-service'
import type { ManagerDashboardData } from '../types'

type ManagerDashboardPageProps = {
  service?: AnalyticsService
}

function toNum(value: string | number | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function formatBrl(value: string | number): string {
  return toNum(value).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

function formatMonthLabel(monthIso: string): string {
  const [year, month] = monthIso.split('-')
  if (!year || !month) return monthIso
  return `${month}/${year}`
}

function formatDateBr(dateIso: string | null): string {
  if (!dateIso) return '—'
  const clean = dateIso.slice(0, 10)
  const [year, month, day] = clean.split('-')
  return year && month && day ? `${day}/${month}/${year}` : dateIso
}

export function ManagerDashboardPage({
  service = analyticsService,
}: ManagerDashboardPageProps) {
  const { user, tenant } = useAuth()
  const [dashboard, setDashboard] = useState<ManagerDashboardData | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL')
  const [loading, setLoading] = useState(true)
  const [recalculating, setRecalculating] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  const [attempt, setAttempt] = useState(0)
  const tenantId = user?.tenantId

  // O estado inicial já é "carregando"; o efeito só altera estado quando a resposta chega.
  useEffect(() => {
    let active = true
    service.getDashboard(tenantId)
      .then((data) => {
        if (!active) return
        setDashboard(data)
        setError('')
      })
      .catch((err: unknown) => { if (active) setError(userFacingError(err)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [service, tenantId, attempt])

  function retry() {
    setLoading(true)
    setError('')
    setAttempt((value) => value + 1)
  }

  async function handleRecalculate() {
    setRecalculating(true)
    setError('')
    setFeedback('')
    try {
      const updated = await service.recalculateForecasts(user?.tenantId)
      setDashboard(updated)
      setFeedback('Previsão por categoria recalculada com média móvel ponderada.')
    } catch (err) {
      setError(userFacingError(err))
    } finally {
      setRecalculating(false)
    }
  }

  const nextMonthTotalForecast = useMemo(() => {
    if (!dashboard) return 0
    return dashboard.forecast_by_category.reduce(
      (sum, item) => sum + toNum(item.next_month_predicted_amount),
      0,
    )
  }, [dashboard])

  const chartSeries = useMemo(() => {
    if (!dashboard) return []
    const historicalPoints = dashboard.spending_by_month.map((m) => {
      const val =
        selectedCategory === 'ALL'
          ? toNum(m.total_amount)
          : toNum(
              m.by_category.find((c) => c.category_name === selectedCategory)
                ?.total_amount,
            )
      return {
        month: m.month,
        label: formatMonthLabel(m.month),
        amount: val,
        kind: 'historical' as const,
      }
    })

    const forecastMonthsMap = new Map<string, number>()
    for (const cat of dashboard.forecast_by_category) {
      if (selectedCategory !== 'ALL' && cat.category_name !== selectedCategory) {
        continue
      }
      for (const pred of cat.predictions) {
        forecastMonthsMap.set(
          pred.month,
          (forecastMonthsMap.get(pred.month) ?? 0) + toNum(pred.predicted_amount),
        )
      }
    }

    const forecastPoints = Array.from(forecastMonthsMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({
        month,
        label: `${formatMonthLabel(month)} (Prev.)`,
        amount: Math.round(amount * 100) / 100,
        kind: 'forecast' as const,
      }))

    return [...historicalPoints, ...forecastPoints]
  }, [dashboard, selectedCategory])

  const maxChartAmount = useMemo(() => {
    const maxVal = chartSeries.reduce((acc, p) => Math.max(acc, p.amount), 0)
    return maxVal > 0 ? maxVal : 1
  }, [chartSeries])

  return (
    <AppPageLayout
      eyebrow="Analytics & Módulo Preditivo · S6-06"
      title="Dashboard do Gestor e Previsão de Gastos"
      description="Acompanhe os gastos de viagens por categoria e por mês, o fluxo de aprovação do seu tenant e a projeção futura calculada com média móvel ponderada."
      actions={
        <Button
          type="button"
          variant="secondary"
          loading={recalculating}
          onClick={() => void handleRecalculate()}
        >
          Recalcular previsão
        </Button>
      }
    >
      {error && <FeedbackMessage tone="error">{error}</FeedbackMessage>}
      {error && !dashboard && !loading && (
        <Button type="button" variant="secondary" onClick={retry}>Tentar novamente</Button>
      )}
      {feedback && <FeedbackMessage tone="success">{feedback}</FeedbackMessage>}

      {dashboard?.usingDemoFallback && (
        <aside className="demo-mode-notice" aria-label="Modo de demonstração S6-05">
          Exibindo dados de demonstração do tenant{' '}
          <strong>{tenant?.name || dashboard.tenant_id}</strong> (6 meses de viagens
          encerradas e aprovadas — S6-05).
        </aside>
      )}

      {loading && !dashboard ? (
        <section className="s3-card" aria-busy="true">
          <p className="s3-empty">Carregando indicadores do dashboard...</p>
        </section>
      ) : dashboard ? (
        <div className="s3-stack">
          {/* KPIs principais (S6-06 + Preditivo) */}
          <div className="s3-grid s3-grid-2" aria-label="Indicadores principais">
            <section className="s3-card">
              <p className="s3-eyebrow">Gasto acumulado (6 meses)</p>
              <h2 className="s3-section-title" data-testid="kpi-total-spent">
                {formatBrl(dashboard.total_spent)}
              </h2>
              <p className="s3-muted">
                {dashboard.approved_trips_count} viagens encerradas e aprovadas no
                tenant
              </p>
            </section>

            <section className="s3-card">
              <p className="s3-eyebrow">Previsão para o próximo mês (MMP)</p>
              <h2 className="s3-section-title" data-testid="kpi-next-month-forecast">
                {formatBrl(nextMonthTotalForecast)}
              </h2>
              <p className="s3-muted">
                Média móvel ponderada calculada pelo job do Celery Beat
              </p>
            </section>

            <section className="s3-card">
              <p className="s3-eyebrow">Viagens aguardando aprovação</p>
              <h2 className="s3-section-title" data-testid="kpi-pending-approvals">
                {dashboard.pending_approval_count}
              </h2>
              <p className="s3-muted">
                Viagens encerradas pendentes de revisão do gestor
              </p>
            </section>

            <section className="s3-card">
              <p className="s3-eyebrow">Tempo médio de aprovação</p>
              <h2 className="s3-section-title" data-testid="kpi-avg-approval-time">
                {dashboard.average_approval_time_hours}h
              </h2>
              <p className="s3-muted">
                Média entre o encerramento da viagem e a aprovação final
              </p>
            </section>
          </div>

          {/* Gráfico de Previsão por Categoria com Média Móvel Ponderada */}
          <section
            className="s3-card"
            aria-labelledby="predictive-chart-heading"
            data-testid="predictive-forecast-chart"
          >
            <div className="s3-row-between">
              <div>
                <p className="s3-eyebrow">Módulo Preditivo · Celery Beat + Postgres</p>
                <h2 id="predictive-chart-heading" className="s3-section-title">
                  Gráfico de Histórico vs. Previsão por Categoria (Média Móvel Ponderada)
                </h2>
              </div>
              <label className="s3-inline-field">
                <span className="s3-muted">Filtrar categoria:</span>{' '}
                <select
                  aria-label="Filtrar categoria do gráfico preditivo"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                >
                  <option value="ALL">Todas as categorias</option>
                  {dashboard.forecast_by_category.map((cat) => (
                    <option key={cat.category_id} value={cat.category_name}>
                      {cat.category_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <svg
              role="img"
              aria-label="Gráfico de barras de gastos mensais e previsão por média móvel ponderada"
              viewBox="0 0 760 220"
              style={{ width: '100%', height: '220px', marginTop: '1rem' }}
            >
              {chartSeries.map((point, index) => {
                const slotWidth = 720 / Math.max(chartSeries.length, 1)
                const barWidth = Math.min(48, slotWidth * 0.65)
                const x = 24 + index * slotWidth + (slotWidth - barWidth) / 2
                const barHeight = Math.max(
                  6,
                  Math.round((point.amount / maxChartAmount) * 140),
                )
                const y = 165 - barHeight
                const isForecast = point.kind === 'forecast'
                return (
                  <g key={point.month}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      rx={6}
                      fill={isForecast ? '#0284c7' : '#0f766e'}
                      opacity={isForecast ? 0.88 : 1}
                    />
                    <text
                      x={x + barWidth / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#0f172a"
                    >
                      {formatBrl(point.amount)}
                    </text>
                    <text
                      x={x + barWidth / 2}
                      y={186}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight={isForecast ? '700' : '500'}
                      fill={isForecast ? '#0369a1' : '#334155'}
                    >
                      {point.label}
                    </text>
                  </g>
                )
              })}
            </svg>

            <div className="s3-table-wrap" style={{ marginTop: '1rem' }}>
              <table className="s3-table" aria-label="Previsão de gastos por categoria">
                <thead>
                  <tr>
                    <th>Categoria</th>
                    <th>Média histórica (6m)</th>
                    <th>Próximo mês (MMP)</th>
                    <th>Projeção trimestral (próximos 3 meses)</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.forecast_by_category.map((cat) => (
                    <tr key={cat.category_id}>
                      <td>
                        <strong>{cat.category_name}</strong>
                      </td>
                      <td>{formatBrl(cat.historical_monthly_average)}</td>
                      <td>
                        <span className="s3-badge s3-badge-active">
                          {formatBrl(cat.next_month_predicted_amount)}
                        </span>
                      </td>
                      <td>
                        {cat.predictions
                          .map(
                            (p) =>
                              `${formatMonthLabel(p.month)}: ${formatBrl(p.predicted_amount)}`,
                          )
                          .join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* S6-06: Gastos por Categoria e por Mês */}
          <div className="s3-grid s3-grid-2">
            <section className="s3-card" aria-labelledby="spending-by-cat-heading">
              <p className="s3-eyebrow">Distribuição acumulada</p>
              <h2 id="spending-by-cat-heading" className="s3-section-title">
                Gastos por Categoria
              </h2>
              <div className="s3-stack" style={{ marginTop: '0.75rem' }}>
                {dashboard.spending_by_category.map((cat) => (
                  <div key={cat.category_id} className="s3-card-Compact">
                    <div className="s3-row-between">
                      <strong>{cat.category_name}</strong>
                      <span>
                        {formatBrl(cat.total_amount)} ({cat.percentage}%)
                      </span>
                    </div>
                    <div
                      style={{
                        height: '8px',
                        background: '#e2e8f0',
                        borderRadius: '999px',
                        overflow: 'hidden',
                        marginTop: '0.35rem',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(cat.percentage, 2))}%`,
                          height: '100%',
                          background: '#0f766e',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="s3-card" aria-labelledby="spending-by-month-heading">
              <p className="s3-eyebrow">Série histórica (6 meses)</p>
              <h2 id="spending-by-month-heading" className="s3-section-title">
                Gastos por Mês
              </h2>
              <div className="s3-table-wrap" style={{ marginTop: '0.75rem' }}>
                <table className="s3-table" aria-label="Gastos por mês">
                  <thead>
                    <tr>
                      <th>Mês</th>
                      <th>Total no mês</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.spending_by_month.map((item) => (
                      <tr key={item.month}>
                        <td>{formatMonthLabel(item.month)}</td>
                        <td>
                          <strong>{formatBrl(item.total_amount)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* S6-06: Viagens aguardando aprovação */}
          <section className="s3-card" aria-labelledby="pending-trips-heading">
            <div className="s3-row-between">
              <div>
                <p className="s3-eyebrow">Fluxo de aprovação · S6-06</p>
                <h2 id="pending-trips-heading" className="s3-section-title">
                  Viagens Aguardando Aprovação ({dashboard.pending_approval_count})
                </h2>
              </div>
              <span className="s3-badge s3-badge-pending">
                Tempo médio de aprovação: {dashboard.average_approval_time_hours}h
              </span>
            </div>

            {dashboard.pending_approval_trips.length === 0 ? (
              <p className="s3-empty">
                Nenhuma viagem aguardando aprovação neste momento.
              </p>
            ) : (
              <div className="s3-table-wrap" style={{ marginTop: '0.75rem' }}>
                <table
                  className="s3-table"
                  aria-label="Viagens aguardando aprovação"
                >
                  <thead>
                    <tr>
                      <th>Colaborador</th>
                      <th>Cidade / Destino</th>
                      <th>Período</th>
                      <th>Despesas</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.pending_approval_trips.map((trip) => (
                      <tr key={trip.trip_id}>
                        <td>{trip.user_name}</td>
                        <td>
                          <strong>{trip.origin_city}</strong>
                        </td>
                        <td>
                          {formatDateBr(trip.start_date)} até{' '}
                          {formatDateBr(trip.end_date)}
                        </td>
                        <td>{trip.expense_count} itens</td>
                        <td>
                          <strong>{formatBrl(trip.total_amount)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </AppPageLayout>
  )
}
