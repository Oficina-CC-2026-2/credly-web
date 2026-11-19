import { useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { formatDate } from '../../approvals/format'
import { userFacingError } from '../../sprint3/error-message'
import type { ReimbursementPolicy } from '../types'
import type { PolicyAdminService } from './policy-admin-service'

function today() {
  return new Date().toLocaleDateString('sv-SE')
}

// GET /policies/effective?expense_date=: qual política vale para uma despesa naquela data.
export function EffectivePolicyCard({ service }: { service: PolicyAdminService }) {
  const [date, setDate] = useState(today)
  const [policy, setPolicy] = useState<ReimbursementPolicy | null>(null)
  const [error, setError] = useState('')
  const [dateError, setDateError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (loading) return
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setDateError('Informe a data da despesa.'); return }
    setDateError(''); setError(''); setPolicy(null)
    setLoading(true)
    try {
      setPolicy(await service.getEffectivePolicy(date))
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="settings-card" aria-labelledby="effective-policy-title">
      <p className="section-eyebrow">Vigência</p>
      <h2 id="effective-policy-title">Política vigente em uma data</h2>
      <form className="inline-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="field-group">
          <label htmlFor="effective-date">Data da despesa</label>
          <input id="effective-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-invalid={Boolean(dateError)} disabled={loading} />
          {dateError ? <p className="field-error" role="alert">{dateError}</p> : null}
        </div>
        <Button type="submit" loading={loading}>Consultar</Button>
      </form>
      <FeedbackMessage tone="error">{error}</FeedbackMessage>
      {policy ? (
        <dl className="effective-policy" aria-label="Política vigente">
          <div><dt>Política</dt><dd>{policy.nome}</dd></div>
          <div><dt>Versão</dt><dd>{policy.versao}</dd></div>
          <div><dt>Vigente desde</dt><dd>{formatDate(policy.vigente_desde)}</dd></div>
          <div><dt>Situação</dt><dd>{policy.ativa ? 'Ativa' : 'Histórica'}</dd></div>
        </dl>
      ) : null}
    </section>
  )
}
