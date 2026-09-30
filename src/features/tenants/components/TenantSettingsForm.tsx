import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { userFacingError } from '../../sprint3/error-message'
import { tenantService, type TenantService } from '../services/tenant-service'
import type { TenantDetails } from '../types'

type Props = { service?: TenantService; onSaved?(tenant: TenantDetails): void; onReady?(ready: boolean): void }

function formatCnpj(value: string) {
  const digits = value.replace(/\D/g, '')
  return digits.length === 14 ? digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : value
}

function normalizedName(value: string) { return value.trim().replace(/\s+/g, ' ') }
function validateName(value: string) {
  const normalized = normalizedName(value)
  if (!normalized) return 'Informe o nome da empresa.'
  if (normalized.length < 2) return 'O nome deve ter pelo menos 2 caracteres.'
  if (normalized.length > 200) return 'O nome deve ter no máximo 200 caracteres.'
  return ''
}

export function TenantSettingsForm({ service = tenantService, onSaved, onReady }: Props) {
  const [tenant, setTenant] = useState<TenantDetails | null>(null)
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [nameError, setNameError] = useState('')
  const dirty = Boolean(tenant && normalizedName(name) !== tenant.name)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { const loaded = await service.getCurrentTenant(); setTenant(loaded); setName(loaded.name); onReady?.(true) }
    catch (reason) { setError(userFacingError(reason)); onReady?.(false) }
    finally { setLoading(false) }
  }, [onReady, service])

  useEffect(() => { const timer = globalThis.setTimeout(() => { void load() }, 0); return () => globalThis.clearTimeout(timer) }, [load])
  useEffect(() => {
    if (!dirty) return undefined
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    globalThis.addEventListener('beforeunload', warn)
    return () => globalThis.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const validation = validateName(name)
    setNameError(validation)
    if (validation || !dirty) return
    setSaving(true); setError(''); setSuccess('')
    try {
      const updated = await service.updateCurrentTenant({ name: normalizedName(name) })
      setTenant(updated); setName(updated.name); setSuccess('Dados da empresa atualizados com sucesso.'); onSaved?.(updated)
    } catch (reason) { setError(userFacingError(reason)) }
    finally { setSaving(false) }
  }

  if (loading) return <section className="panel-state" aria-busy="true"><p role="status">Carregando dados da empresa…</p></section>
  if (!tenant) return <section className="panel-state"><FeedbackMessage tone="error">{error}</FeedbackMessage><Button type="button" onClick={() => void load()}>Tentar novamente</Button></section>

  return (
    <form className="settings-card tenant-form" onSubmit={(event) => void submit(event)} noValidate>
      <div><p className="section-eyebrow">Empresa autenticada</p><h2>Dados da empresa</h2></div>
      <div className="settings-form-grid">
        <div className="field-group settings-form-grid__wide">
          <label htmlFor="tenant-name">Nome da empresa</label>
          <input id="tenant-name" value={name} maxLength={200} disabled={saving} aria-invalid={Boolean(nameError)} aria-describedby={nameError ? 'tenant-name-error' : 'tenant-name-help'} onChange={(event) => { setName(event.target.value); setNameError(''); setSuccess('') }} />
          <small id="tenant-name-help">Este é o único campo editável pelo Admin.</small>
          {nameError ? <p id="tenant-name-error" className="field-error" role="alert">{nameError}</p> : null}
        </div>
        <div className="field-group"><label htmlFor="tenant-cnpj">CNPJ</label><input id="tenant-cnpj" value={formatCnpj(tenant.cnpj)} readOnly aria-readonly="true" /></div>
        <div className="field-group"><label htmlFor="tenant-plan">Plano</label><input id="tenant-plan" value={tenant.plan} readOnly aria-readonly="true" /></div>
        <div className="field-group"><label htmlFor="tenant-status">Status</label><input id="tenant-status" value={tenant.status === 'active' ? 'Ativa' : 'Suspensa'} readOnly aria-readonly="true" /></div>
      </div>
      <FeedbackMessage tone="success">{success}</FeedbackMessage><FeedbackMessage tone="error">{error}</FeedbackMessage>
      <div className="form-actions form-actions--spread">
        <span className="unsaved-indicator" aria-live="polite">{dirty ? 'Alterações não salvas' : 'Dados salvos'}</span>
        <Button type="button" variant="secondary" disabled={!dirty || saving} onClick={() => { setName(tenant.name); setNameError(''); setError(''); setSuccess('') }}>Cancelar alterações</Button>
        <Button type="submit" loading={saving} disabled={!dirty}>Salvar alterações</Button>
      </div>
    </form>
  )
}
