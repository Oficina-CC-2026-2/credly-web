import { useState } from 'react'
import { formatCurrency, formatInstant, formatMonth } from '../../approvals/format'
import { ALL_CATEGORIES, buildChartSeries, type DashboardView } from '../dashboard-view'
import type { ManagerDashboardResponse } from '../types'

const METHOD_LABELS: Record<string, string> = { weighted_moving_average: 'Média móvel ponderada' }

// Histórico mensal e previsão por categoria (S6-13), com filtro de categoria no gráfico.
export function ForecastPanel({ data, view }: { data: ManagerDashboardResponse; view: DashboardView }) {
  const [chosen, setChosen] = useState(ALL_CATEGORIES)
  const categories = view.forecastByCategory
  // A categoria escolhida pode sumir depois de recarregar; volta para "todas".
  const selected = categories.some((category) => category.category_id === chosen) ? chosen : ALL_CATEGORIES
  const series = buildChartSeries(data, selected)
  const max = Math.max(1, ...series.map((point) => point.amount))
  const slot = 720 / Math.max(series.length, 1)
  const barWidth = Math.min(48, slot * 0.65)
  const method = categories[0].method
  const windowMonths = categories[0].window_months
  const calculatedAt = data.forecasts.map((record) => record.calculated_at).sort().at(-1)

  return (
    <section className="approval-chart analytics-forecast" aria-labelledby="forecast-heading">
      <div className="analytics-forecast__heading">
        <div>
          <h2 id="forecast-heading">Histórico e previsão por categoria</h2>
          <p>
            {METHOD_LABELS[method] ?? method} sobre os últimos {windowMonths} meses
            {calculatedAt ? ` · calculada em ${formatInstant(calculatedAt)}` : ''}.
          </p>
        </div>
        <label className="analytics-field">
          <span>Categoria do gráfico</span>
          <select value={selected} onChange={(event) => setChosen(event.target.value)}>
            <option value={ALL_CATEGORIES}>Todas as categorias</option>
            {categories.map((category) => (
              <option key={category.category_id} value={category.category_id}>{category.category_name}</option>
            ))}
          </select>
        </label>
      </div>

      <svg
        role="img"
        aria-label="Gráfico de barras com o gasto de cada mês e a previsão dos próximos meses"
        viewBox="0 0 760 220"
        className="analytics-forecast__chart"
      >
        {series.map((point, index) => {
          const x = 24 + index * slot + (slot - barWidth) / 2
          const height = Math.max(6, Math.round((point.amount / max) * 140))
          const y = 165 - height
          const forecast = point.kind === 'forecast'
          return (
            <g key={`${point.kind}-${point.month}`}>
              <rect x={x} y={y} width={barWidth} height={height} rx={6} fill={forecast ? '#394dce' : '#0f766e'} opacity={forecast ? 0.85 : 1} />
              <text x={x + barWidth / 2} y={y - 6} textAnchor="middle" fontSize="10" fill="#14213d">
                {formatCurrency(point.amount)}
              </text>
              <text x={x + barWidth / 2} y={186} textAnchor="middle" fontSize="10" fontWeight={forecast ? '700' : '500'} fill="#334155">
                {formatMonth(point.month)}{forecast ? ' (prev.)' : ''}
              </text>
            </g>
          )
        })}
      </svg>

      <table className="analytics-table" aria-label="Previsão de gastos por categoria">
        <thead>
          <tr>
            <th scope="col">Categoria</th>
            <th scope="col">Média mensal ({windowMonths} meses)</th>
            <th scope="col">Próximo mês</th>
            <th scope="col">Meses seguintes</th>
          </tr>
        </thead>
        <tbody>
          {categories.map((category) => (
            <tr key={category.category_id}>
              <th scope="row">{category.category_name}</th>
              <td>{formatCurrency(category.historical_monthly_average)}</td>
              <td><strong>{formatCurrency(category.next_month_predicted_amount)}</strong></td>
              <td>
                {category.predictions.length
                  ? category.predictions.map((item) => `${formatMonth(item.month)}: ${formatCurrency(item.predicted_amount)}`).join(' · ')
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
