import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/auth/Button'
import { AppPageLayout } from '../sprint3/components/AppPageLayout'
import { approvalService, errorMessage, money, type TripDetail } from './service'
import './approvals.css'

export function ManagerDashboard() {
  const [trips, setTrips] = useState<TripDetail[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  useEffect(() => {
    let active = true
    approvalService.list().then((items) => approvalService.details(items))
      .then((items) => { if (active) setTrips(items) })
      .catch((value: unknown) => { if (active) setError(errorMessage(value)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])
  const invalid = Boolean(start && end && start > end)
  const expenses = invalid ? [] : trips.flatMap((trip) => trip.expenses.map((expense) => ({ ...expense, category: trip.totals_by_category.find((item) => item.category_id === expense.category_id)?.category_name ?? 'Sem categoria' })))
    .filter((expense) => (!start || expense.expense_date >= start) && (!end || expense.expense_date <= end))
  // Somar centavos evita divergência de ponto flutuante nos indicadores.
  const totalCents = expenses.reduce((sum, item) => sum + Math.round(Number(item.amount) * 100), 0)
  const categories = new Map<string, number>()
  const months = new Map<string, number>()
  for (const expense of expenses) {
    const cents = Math.round(Number(expense.amount) * 100)
    categories.set(expense.category, (categories.get(expense.category) ?? 0) + cents)
    const month = expense.expense_date.slice(0, 7)
    months.set(month, (months.get(month) ?? 0) + cents)
  }
  const categoryRows = [...categories].sort((a, b) => b[1] - a[1])
  const monthRows = [...months].sort((a, b) => a[0].localeCompare(b[0]))
  const pending = trips.filter((trip) => trip.status === 'aguardando_aprovacao').length
  function reload() { setLoading(true); setError(''); setAttempt((value) => value + 1) }

  function chart(rows: [string, number][], type: 'category' | 'month') {
    const max = Math.max(1, ...rows.map(([, value]) => value))
    return rows.length ? <table className="approval-chart-table"><caption className="sr-only">{type === 'category' ? 'Gastos por categoria' : 'Gastos por mês'}</caption>
      <thead><tr><th scope="col">{type === 'category' ? 'Categoria' : 'Mês'}</th><th scope="col">Valor</th></tr></thead>
      <tbody>{rows.map(([label, cents]) => <tr key={label}><th scope="row">{type === 'month' ? label.split('-').reverse().join('/') : label}</th><td><strong>{money(cents / 100)}</strong><span className="approval-chart-track" aria-hidden="true"><span style={{ width: `${cents / max * 100}%` }} /></span></td></tr>)}</tbody>
    </table> : <p className="approval-empty">Nenhuma despesa neste período.</p>
  }

  return <AppPageLayout eyebrow="Visão do gestor" title="Gastos do seu time" description="Acompanhe os gastos registrados e as solicitações que precisam da sua atenção."
    actions={<Link className="approval-open" to="/app/admin/aprovacoes">Ir para aprovações →</Link>}>
    <div className="approval-toolbar"><label>Despesas a partir de<input type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label><label>Até<input type="date" min={start} value={end} onChange={(event) => setEnd(event.target.value)} /></label><Button variant="secondary" onClick={reload} disabled={loading}>Atualizar dados</Button></div>
    {invalid && <p role="alert" className="approval-error">A data final deve ser igual ou posterior à inicial.</p>}
    {loading ? <p role="status" className="approval-empty">Consolidando as despesas do seu time…</p> : error ? <div role="alert" className="approval-error"><p>{error}</p><Button onClick={reload}>Tentar novamente</Button></div> : <>
      <div className="approval-metrics">
        <div><span>Gastos registrados no período</span><strong>{invalid ? '—' : money(totalCents / 100)}</strong><small>{expenses.length} despesas · inclui todas as avaliações de política</small></div>
        <div><span>Aguardando aprovação</span><strong>{pending}</strong><small>Fila atual · todos os períodos</small></div>
        <div><span>Tempo médio de aprovação</span><strong>—</strong><small>Disponível quando o serviço informar as datas de envio e decisão.</small></div>
      </div>
      <div className="approval-dashboard-grid"><section className="approval-chart"><h2>Gastos por categoria</h2><p>Distribuição das despesas no período selecionado.</p>{chart(categoryRows, 'category')}</section><section className="approval-chart"><h2>Gastos por mês</h2><p>Valores agrupados pela data de cada despesa.</p>{chart(monthRows, 'month')}</section></div>
    </>}
  </AppPageLayout>
}
