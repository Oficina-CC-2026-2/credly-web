import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, ApiUnavailableError, InvalidCredentialsError } from '../auth/services/auth-errors'
import { Button } from '../../components/auth/Button'
import { formatInstant, formatMonth } from '../../lib/datetime'
import { AppPageLayout } from '../sprint3/components/AppPageLayout'
import { dashboardService, type DashboardMetrics, type DashboardService } from './dashboard-service'
import './dashboard.css'

type DashboardFailure = { message: string; action: 'login' | 'retry' | null }

function dashboardFailure(error: unknown): DashboardFailure {
  if (error instanceof InvalidCredentialsError || (error instanceof ApiError && error.status === 401)) {
    return { message: 'Sua sessão expirou. Entre novamente para consultar as métricas.', action: 'login' }
  }
  if (error instanceof ApiError && error.status === 403) {
    return { message: 'Seu usuário não tem permissão para consultar as métricas globais.', action: null }
  }
  if (error instanceof ApiUnavailableError) {
    return { message: 'Não foi possível conectar ao Credly. Confira sua conexão e tente novamente.', action: 'retry' }
  }
  return { message: 'As métricas estão indisponíveis. Tente novamente em instantes.', action: 'retry' }
}

export function SuperAdminDashboardPage({ service = dashboardService }: { service?: DashboardService }) {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [error, setError] = useState<DashboardFailure | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    service.load().then(
      (data) => { if (active) setMetrics(data) },
      (failure: unknown) => { if (active) setError(dashboardFailure(failure)) },
    )
    return () => { active = false }
  }, [service, attempt])

  function reload() {
    setMetrics(null)
    setError(null)
    setAttempt((value) => value + 1)
  }

  return (
    <AppPageLayout
      eyebrow="Plataforma"
      title="Dashboard do Super Admin"
      description="Visão global das empresas, viagens e processamento das notas."
    >
      {error ? (
        <section className="settings-card" role="alert">
          <p>{error.message}</p>
          {error.action === 'retry' && <Button type="button" onClick={reload}>Tentar novamente</Button>}
          {error.action === 'login' && <Link to="/login/superadmin">Entrar novamente</Link>}
        </section>
      ) : !metrics ? <p role="status">Carregando métricas…</p> : (
        <>
          <dl className="platform-metrics">
            <div className="settings-card"><dt>Tenants ativos</dt><dd>{metrics.active_tenants}</dd></div>
            <div className="settings-card"><dt>Notas com falha de OCR</dt><dd>{metrics.failed_receipts}</dd></div>
          </dl>
          <p>Os indicadores representam o estado atual. Falhas contam notas, uma vez por nota, em todo o histórico.</p>
          <section className="settings-card" aria-labelledby="monthly-trips-title">
            <h2 id="monthly-trips-title">Viagens por mês</h2>
            <p>Últimos seis meses, incluindo o atual em UTC, pela data de início da viagem.</p>
            {metrics.trips_by_month.every((month) => month.count === 0) && <p role="status">Nenhuma viagem neste período.</p>}
            <table className="platform-trips">
              <caption>Quantidade de viagens por competência</caption>
              <thead><tr><th scope="col">Mês</th><th scope="col">Viagens</th></tr></thead>
              <tbody>{metrics.trips_by_month.map((item) => (
                <tr key={item.month}><th scope="row">{formatMonth(item.month)}</th><td>{item.count}</td></tr>
              ))}</tbody>
            </table>
          </section>
          <p>Atualizado em {formatInstant(metrics.generated_at)}.</p>
          <Button type="button" variant="secondary" onClick={reload}>Atualizar métricas</Button>
        </>
      )}
    </AppPageLayout>
  )
}
