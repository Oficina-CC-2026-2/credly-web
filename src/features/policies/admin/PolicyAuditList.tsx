import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../../components/auth/Button'
import { formatDateTime } from '../../notifications/format'
import { userFacingError } from '../../sprint3/error-message'
import type { ReimbursementPolicy } from '../types'
import type { PolicyAdminService } from './policy-admin-service'
import { auditActionLabel, describeAuditChanges, type AuditEntry } from './types'

type PolicyAuditListProps = {
  service: PolicyAdminService
  policies: readonly ReimbursementPolicy[]
  userNames: ReadonlyMap<string, string>
  // Muda quando uma política é criada, editada ou removida, para recarregar a trilha.
  refreshKey: number
}

export function PolicyAuditList({ service, policies, userNames, refreshKey }: PolicyAuditListProps) {
  const [policyId, setPolicyId] = useState('')
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setEntries(await service.listAudit(policyId || undefined))
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setLoading(false)
    }
  }, [policyId, service])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void load() }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [load, refreshKey])

  const policyName = (id: string | null) => {
    const policy = policies.find((item) => item.id === id)
    return policy ? `${policy.nome} · v${policy.versao}` : 'Política removida'
  }

  return (
    <section className="settings-card" aria-labelledby="policy-audit-title">
      <div className="section-heading">
        <div>
          <p className="section-eyebrow">Histórico</p>
          <h2 id="policy-audit-title">Auditoria das políticas</h2>
        </div>
        <Button type="button" variant="secondary" onClick={() => void load()} disabled={loading}>Atualizar</Button>
      </div>
      <div className="field-group search-field">
        <label htmlFor="audit-policy">Filtrar por política</label>
        <select id="audit-policy" value={policyId} onChange={(event) => setPolicyId(event.target.value)}>
          <option value="">Todas as políticas</option>
          {policies.map((policy) => <option key={policy.id} value={policy.id}>{policy.nome} · v{policy.versao}</option>)}
        </select>
      </div>
      {error ? (
        <div className="inline-error" role="alert">
          <p>{error}</p>
          <Button type="button" variant="secondary" onClick={() => void load()}>Tentar novamente</Button>
        </div>
      ) : loading && !entries ? (
        <div className="panel-state" aria-busy="true"><p role="status">Carregando auditoria…</p></div>
      ) : entries && entries.length === 0 ? (
        <div className="empty-state" role="status"><strong>Nenhum registro de auditoria</strong><p>Criações, edições e remoções de políticas e regras aparecem aqui.</p></div>
      ) : entries ? (
        <div className="rule-table-wrapper">
          <table className="rule-table" aria-busy={loading}>
            <caption className="sr-only">Registros de auditoria das políticas, do mais recente para o mais antigo</caption>
            <thead>
              <tr><th scope="col">Quando</th><th scope="col">Ação</th><th scope="col">Política</th><th scope="col">Quem</th><th scope="col">Alterações</th></tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const changes = describeAuditChanges(entry)
                return (
                  <tr key={entry.key}>
                    <td>{entry.date ? formatDateTime(entry.date) : '—'}</td>
                    <td>{auditActionLabel(entry.action)}</td>
                    <td>{policyName(entry.policyId)}</td>
                    <td>{(entry.userId && userNames.get(entry.userId)) || 'Usuário não identificado'}</td>
                    <td>{changes.length ? <ul className="audit-changes">{changes.map((line) => <li key={line}>{line}</li>)}</ul> : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}
