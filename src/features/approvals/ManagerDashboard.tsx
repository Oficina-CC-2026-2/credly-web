import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/auth/Button'
import { useAuth } from '../auth/use-auth'
import { AppPageLayout } from '../sprint3/components/AppPageLayout'
import { errorMessage, formatCurrency, formatDate, formatDuration, formatMonth } from './format'
import { approvalService } from './services/approval-service'
import type { ManagerDashboardData } from './types'
import './approvals.css'

// S6-06: os indicadores vêm agregados da API (GET /analytics/dashboard), já sem
// despesas rejeitadas nem despesas de viagens rejeitadas.
export function ManagerDashboard() {
  const { user } = useAuth()
  const canDecide = user?.role === 'admin'
  const [data, setData] = useState<ManagerDashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [query, setQuery] = useState({ start: '', end: '', attempt: 0 })
  const invalid = Boolean(start && end && start > end)

  useEffect(() => {
    let active = true
    approvalService.getManagerDashboard(query.start, query.end)
      .then((value) => { if (active) { setData(value); setError('') } })
      .catch((value: unknown) => { if (active) setError(errorMessage(value)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [query])

  function apply() {
    if (invalid || loading) return
    setLoading(true)
    setQuery((current) => ({ start, end, attempt: current.attempt + 1 }))
  }

  function chart(rows: { label: string; amount: string }[], caption: string, heading: string) {
    const max = Math.max(1, ...rows.map((row) => Number(row.amount)))
    return rows.length ? <table className="approval-chart-table"><caption className="sr-only">{caption}</caption>
      <thead><tr><th scope="col">{heading}</th><th scope="col">Valor</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.label}><th scope="row">{row.label}</th><td><strong>{formatCurrency(row.amount)}</strong><span className="approval-chart-track" aria-hidden="true"><span style={{ width: `${Number(row.amount) / max * 100}%` }} /></span></td></tr>)}</tbody>
    </table> : <p className="approval-empty">Nenhuma despesa neste período.</p>
  }

  const average = data?.approval_time.average_seconds
  return <AppPageLayout eyebrow="Visão do gestor" title="Gastos do seu time" description="Acompanhe os gastos registrados e as solicitações que precisam da sua atenção."
    actions={canDecide ? <Link className="approval-open" to="/app/admin/aprovacoes">Ir para aprovações →</Link> : undefined}>
    {/* Sem suporte a type="month" (ex.: Safari desktop) o campo vira texto; pattern guia o formato. */}
    <form className="approval-toolbar" onSubmit={(event) => { event.preventDefault(); apply() }}>
      <label>Do mês<input type="month" placeholder="AAAA-MM" pattern="\d{4}-\d{2}" value={start} max={end || undefined} onChange={(event) => setStart(event.target.value)} /></label>
      <label>Até o mês<input type="month" placeholder="AAAA-MM" pattern="\d{4}-\d{2}" value={end} min={start || undefined} onChange={(event) => setEnd(event.target.value)} /></label>
      <Button type="submit" variant="secondary" disabled={invalid} aria-disabled={loading}>Atualizar dados</Button>
    </form>
    {invalid && <p role="alert" className="approval-error">O mês final deve ser igual ou posterior ao inicial.</p>}
    {loading && !data ? <p role="status" className="approval-empty">Consolidando os gastos do seu time…</p> : error ? <div role="alert" className="approval-error"><p>{error}</p><Button onClick={apply}>Tentar novamente</Button></div> : data && <>
      <p className="approval-period" role="status">Período: {formatMonth(data.period.start)} a {formatMonth(data.period.end)}{loading ? ' · atualizando…' : ''}</p>
      <div className="approval-metrics">
        <div><span>Gastos no período</span><strong>{formatCurrency(data.amount)}</strong><small>{data.expense_count} despesas · sem despesas ou viagens rejeitadas</small></div>
        <div><span>Aguardando aprovação</span><strong>{data.pending_approval.count}</strong><small>{formatCurrency(data.pending_approval.amount)} na fila atual · todos os períodos</small></div>
        <div><span>Tempo médio de aprovação</span><strong>{average == null ? '—' : formatDuration(average)}</strong><small>{data.approval_time.decided_trips ? `Do envio à decisão · ${data.approval_time.decided_trips} viagens decididas no período` : 'Nenhuma viagem decidida no período.'}</small></div>
      </div>
      <div className="approval-dashboard-grid">
        <section className="approval-chart"><h2>Gastos por categoria</h2><p>Distribuição das despesas no período selecionado.</p>{chart(data.by_category.map((row) => ({ label: row.category_name, amount: row.amount })), 'Gastos por categoria', 'Categoria')}</section>
        <section className="approval-chart"><h2>Gastos por mês</h2><p>Valores agrupados pela data de cada despesa.</p>{chart(data.by_month.map((row) => ({ label: formatMonth(row.month), amount: row.amount })), 'Gastos por mês', 'Mês')}</section>
      </div>
      <section className="approval-chart approval-queue" aria-labelledby="oldest-pending"><h2 id="oldest-pending">Há mais tempo na fila</h2><p>Viagens aguardando aprovação, das mais antigas para as mais recentes.</p>
        {data.pending_approval.oldest.length ? <ul>{data.pending_approval.oldest.map((trip) => <li key={trip.trip_id}>
          <div><strong>{trip.user_name}</strong><span>{trip.origin_city}{trip.end_date ? ` · encerrada em ${formatDate(trip.end_date)}` : ''}</span></div>
          <div><strong>{formatCurrency(trip.amount)}</strong><span>{trip.waiting_seconds == null ? 'Envio sem data registrada' : `Aguardando há ${formatDuration(trip.waiting_seconds)}`}</span></div>
          {canDecide && <Link className="approval-open" to={`/app/admin/aprovacoes/${trip.trip_id}`} aria-label={`Revisar viagem de ${trip.user_name}`}>Revisar →</Link>}
        </li>)}</ul> : <p className="approval-empty">Nenhuma viagem aguardando aprovação.</p>}
      </section>
    </>}
  </AppPageLayout>
}
