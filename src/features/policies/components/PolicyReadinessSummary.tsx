import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { policyService, type PolicyService } from '../services/policy-service'
import type { ReimbursementPolicy } from '../types'
import { userFacingError } from '../../sprint3/error-message'

type PolicyReadinessSummaryProps = {
  service?: PolicyService
  onReady?(ready: boolean): void
}

export function PolicyReadinessSummary({ service = policyService, onReady }: PolicyReadinessSummaryProps) {
  const [activePolicy, setActivePolicy] = useState<ReimbursementPolicy | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void service.listPolicies()
      .then((policies) => {
        if (active) { const found = policies.find((policy) => policy.ativa) ?? null; setActivePolicy(found); onReady?.(Boolean(found)) }
      })
      .catch((reason: unknown) => {
        if (active) { setError(userFacingError(reason)); onReady?.(false) }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [onReady, service])

  if (loading) return <div className="panel-state" aria-busy="true"><p role="status">Consultando política ativa…</p></div>
  if (error) return <div className="inline-error" role="alert">{error}</div>

  return (
    <div className="readiness-card">
      {activePolicy ? (
        <>
          <span className="status-badge">Política ativa</span>
          <strong>{activePolicy.nome} · versão {activePolicy.versao}</strong>
          <p>Vigência informada pela API: {activePolicy.vigente_desde}</p>
        </>
      ) : (
        <>
          <strong>Nenhuma política ativa encontrada</strong>
          <p>A política padrão depende das entregas do backend.</p>
        </>
      )}
      <Link className="text-link" to="/app/admin/policies">Abrir gestão de políticas</Link>
    </div>
  )
}
