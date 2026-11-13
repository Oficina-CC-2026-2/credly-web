import { useEffect, useState } from 'react'
import { Button } from '../../components/auth/Button'
import { AppPageLayout } from '../sprint3/components/AppPageLayout'
import { dashboardService, type DashboardMetrics, type DashboardService } from './dashboard-service'
import './dashboard.css'

export function SuperAdminDashboardPage({ service = dashboardService }: { service?: DashboardService }) {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    service.load().then(
      (data) => { if (active) setMetrics(data) },
      () => { if (active) setError(true) },
    )
    return () => { active = false }
  }, [service, attempt])

  function reload() {
    setMetrics(null)
    setError(false)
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
          <p>Não foi possível carregar as métricas. Confira sua conexão e permissão de acesso.</p>
          <Button type="button" onClick={reload}>Tentar novamente</Button>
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
                <tr key={item.month}><th scope="row">{item.month.slice(5)}/{item.month.slice(0, 4)}</th><td>{item.count}</td></tr>
              ))}</tbody>
            </table>
          </section>
          <p>Atualizado em {new Date(metrics.generated_at).toLocaleString('pt-BR')}.</p>
          <Button type="button" variant="secondary" onClick={reload}>Atualizar métricas</Button>
        </>
      )}
    </AppPageLayout>
  )
}
