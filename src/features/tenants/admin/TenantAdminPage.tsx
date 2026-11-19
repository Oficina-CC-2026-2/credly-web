import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { ModalDialog } from '../../../components/ModalDialog'
import { formatInstant } from '../../approvals/format'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { formatCnpj, isValidCnpj, onlyDigits } from '../cnpj'
import { tenantStatusLabels, type TenantDetails } from '../types'
import { tenantAdminService, type TenantAdminService, type TenantEditInput } from './tenant-admin-service'
import '../tenants.css'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const planSuggestions = ['free', 'Profissional', 'Corporativo']

type TenantFormErrors = { name?: string; cnpj?: string; plan?: string }

function validateTenantFields(name: string, cnpj: string, plan: string): TenantFormErrors {
  return {
    name: name.trim().length < 2 ? 'O nome deve ter pelo menos 2 caracteres.' : undefined,
    cnpj: isValidCnpj(cnpj) ? undefined : 'Informe um CNPJ válido com 14 números.',
    plan: plan.trim().length > 50 ? 'O plano pode ter no máximo 50 caracteres.' : undefined,
  }
}

const hasErrors = (errors: TenantFormErrors) => Object.values(errors).some(Boolean)

function CreateTenantForm({ service, onCreated }: { service: TenantAdminService; onCreated: (tenant: TenantDetails) => void }) {
  const [name, setName] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [plan, setPlan] = useState('free')
  const [errors, setErrors] = useState<TenantFormErrors>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setError('')
    const nextErrors = validateTenantFields(name, cnpj, plan)
    setErrors(nextErrors)
    if (hasErrors(nextErrors)) return
    setSaving(true)
    try {
      const created = await service.createTenant({ name, cnpj, plan })
      setName(''); setCnpj(''); setPlan('free')
      onCreated(created)
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="settings-card" aria-labelledby="tenant-create-title">
      <p className="section-eyebrow">Nova empresa</p>
      <h2 id="tenant-create-title">Cadastrar empresa</h2>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <div className="settings-form-grid">
          <div className="field-group">
            <label htmlFor="tenant-create-name">Nome da empresa</label>
            <input id="tenant-create-name" value={name} maxLength={200} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(errors.name)} disabled={saving} />
            {errors.name ? <p className="field-error" role="alert">{errors.name}</p> : null}
          </div>
          <div className="field-group">
            <label htmlFor="tenant-create-cnpj">CNPJ</label>
            <input id="tenant-create-cnpj" inputMode="numeric" value={cnpj} onChange={(event) => setCnpj(event.target.value)} aria-invalid={Boolean(errors.cnpj)} disabled={saving} placeholder="00.000.000/0000-00" />
            {errors.cnpj ? <p className="field-error" role="alert">{errors.cnpj}</p> : null}
          </div>
          <div className="field-group">
            <label htmlFor="tenant-create-plan">Plano</label>
            <input id="tenant-create-plan" list="tenant-plan-options" value={plan} maxLength={50} onChange={(event) => setPlan(event.target.value)} aria-invalid={Boolean(errors.plan)} disabled={saving} />
            <datalist id="tenant-plan-options">{planSuggestions.map((item) => <option key={item} value={item} />)}</datalist>
            {errors.plan ? <p className="field-error" role="alert">{errors.plan}</p> : null}
          </div>
        </div>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        <div className="form-actions">
          <Button type="submit" loading={saving}>Criar empresa</Button>
        </div>
      </form>
    </section>
  )
}

function EditTenantDialog({ tenant, service, onSaved, onClose }: {
  tenant: TenantDetails
  service: TenantAdminService
  onSaved: (tenant: TenantDetails) => void
  onClose: () => void
}) {
  const [name, setName] = useState(tenant.name)
  const [cnpj, setCnpj] = useState(formatCnpj(tenant.cnpj))
  const [plan, setPlan] = useState(tenant.plan)
  const [errors, setErrors] = useState<TenantFormErrors>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setError('')
    const nextErrors = validateTenantFields(name, cnpj, plan)
    setErrors(nextErrors)
    if (hasErrors(nextErrors)) return
    const changes: TenantEditInput = {}
    if (name.trim() !== tenant.name) changes.name = name
    if (onlyDigits(cnpj) !== onlyDigits(tenant.cnpj)) changes.cnpj = cnpj
    if (plan.trim() !== tenant.plan) changes.plan = plan
    if (Object.keys(changes).length === 0) { onClose(); return }
    setSaving(true)
    try {
      onSaved(await service.updateTenant(tenant.id, changes))
    } catch (reason) {
      setError(userFacingError(reason))
      setSaving(false)
    }
  }

  return (
    <ModalDialog title={`Editar ${tenant.name}`} busy={saving} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <div className="field-group">
          <label htmlFor="tenant-edit-name">Nome da empresa</label>
          <input id="tenant-edit-name" value={name} maxLength={200} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(errors.name)} disabled={saving} />
          {errors.name ? <p className="field-error" role="alert">{errors.name}</p> : null}
        </div>
        <div className="field-group">
          <label htmlFor="tenant-edit-cnpj">CNPJ</label>
          <input id="tenant-edit-cnpj" inputMode="numeric" value={cnpj} onChange={(event) => setCnpj(event.target.value)} aria-invalid={Boolean(errors.cnpj)} disabled={saving} />
          {errors.cnpj ? <p className="field-error" role="alert">{errors.cnpj}</p> : null}
        </div>
        <div className="field-group">
          <label htmlFor="tenant-edit-plan">Plano</label>
          <input id="tenant-edit-plan" list="tenant-plan-options" value={plan} maxLength={50} onChange={(event) => setPlan(event.target.value)} aria-invalid={Boolean(errors.plan)} disabled={saving} />
          {errors.plan ? <p className="field-error" role="alert">{errors.plan}</p> : null}
        </div>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={saving}>Salvar</Button>
        </div>
      </form>
    </ModalDialog>
  )
}

function InviteAdminDialog({ tenant, service, onDone, onClose }: {
  tenant: TenantDetails
  service: TenantAdminService
  onDone: (message: string) => void
  onClose: () => void
}) {
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'send' | 'resend' | null>(null)

  async function run(kind: 'send' | 'resend') {
    if (busy) return
    setError('')
    const normalized = email.trim().toLowerCase()
    if (!emailPattern.test(normalized)) { setEmailError('Informe um e-mail válido.'); return }
    setEmailError('')
    setBusy(kind)
    try {
      const invitation = kind === 'send'
        ? await service.inviteAdmin(tenant.id, normalized)
        : await service.resendAdminInvite(tenant.id, normalized)
      onDone(`Convite ${kind === 'send' ? 'enviado' : 'reenviado'} para ${invitation.email}, válido até ${formatInstant(invitation.expiresAt)}.`)
    } catch (reason) {
      setError(userFacingError(reason))
      setBusy(null)
    }
  }

  return (
    <ModalDialog title={`Administrador de ${tenant.name}`} busy={busy !== null} onClose={onClose}>
      <p>
        O primeiro administrador recebe um link por e-mail para criar a senha. Ao aceitar, a empresa passa de
        pendente para ativa. Use “Reenviar” quando o convite expirar.
      </p>
      <form onSubmit={(event) => { event.preventDefault(); void run('send') }} noValidate>
        <div className="field-group">
          <label htmlFor="tenant-admin-email">E-mail do administrador</label>
          <input id="tenant-admin-email" type="email" value={email} onChange={(event) => { setEmail(event.target.value); setEmailError('') }} aria-invalid={Boolean(emailError)} disabled={busy !== null} />
          {emailError ? <p className="field-error" role="alert">{emailError}</p> : null}
        </div>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={busy !== null} onClick={onClose}>Fechar</Button>
          <Button type="button" variant="secondary" loading={busy === 'resend'} disabled={busy === 'send'} onClick={() => void run('resend')}>Reenviar convite</Button>
          <Button type="submit" loading={busy === 'send'} disabled={busy === 'resend'}>Enviar convite</Button>
        </div>
      </form>
    </ModalDialog>
  )
}

type DialogState = { kind: 'edit' | 'invite'; tenant: TenantDetails } | null

export function TenantAdminPage({ service = tenantAdminService }: { service?: TenantAdminService }) {
  const [tenants, setTenants] = useState<TenantDetails[] | null>(null)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [dialog, setDialog] = useState<DialogState>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setTenants(await service.listTenants())
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setLoading(false)
    }
  }, [service])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void load() }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [load])

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    const digits = onlyDigits(search)
    return (tenants ?? []).filter((tenant) => !query
      || tenant.name.toLocaleLowerCase('pt-BR').includes(query)
      || Boolean(digits && tenant.cnpj.includes(digits)))
  }, [search, tenants])

  function created(tenant: TenantDetails) {
    setTenants((current) => [tenant, ...(current ?? [])])
    setSuccess(`${tenant.name} foi cadastrada com status ${tenantStatusLabels[tenant.status].toLowerCase()}. Convide o primeiro administrador para ativá-la.`)
  }

  return (
    <AppPageLayout
      eyebrow="Plataforma"
      title="Empresas"
      description="Cadastre empresas clientes, corrija seus dados e convide o primeiro administrador."
    >
      <FeedbackMessage tone="success">{success}</FeedbackMessage>
      <CreateTenantForm service={service} onCreated={created} />

      <section className="settings-card" aria-labelledby="tenant-admin-list-title">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Plataforma</p>
            <h2 id="tenant-admin-list-title">Empresas cadastradas</h2>
          </div>
          <Button type="button" variant="secondary" onClick={() => void load()} disabled={loading}>Atualizar</Button>
        </div>
        <div className="field-group search-field">
          <label htmlFor="tenant-admin-search">Buscar por nome ou CNPJ</label>
          <input id="tenant-admin-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        {loading && !tenants ? (
          <div className="panel-state" aria-busy="true"><p role="status">Carregando empresas…</p></div>
        ) : tenants && filtered.length === 0 ? (
          <div className="empty-state" role="status">
            <strong>{tenants.length === 0 ? 'Nenhuma empresa cadastrada' : 'Nenhuma empresa encontrada'}</strong>
            <p>{tenants.length === 0 ? 'Use o formulário acima para cadastrar a primeira.' : 'Revise o termo da busca.'}</p>
          </div>
        ) : tenants ? (
          <div className="tenant-list" aria-busy={loading}>
            {filtered.map((tenant) => (
              <article key={tenant.id} className="tenant-row">
                <div>
                  <span className={`status-badge status-badge--${tenant.status}`}>{tenantStatusLabels[tenant.status]}</span>
                  <h3>{tenant.name}</h3>
                  <p>CNPJ {formatCnpj(tenant.cnpj)} · Plano {tenant.plan}</p>
                </div>
                <div className="table-actions">
                  <Button type="button" variant="secondary" aria-label={`Editar ${tenant.name}`} onClick={() => { setSuccess(''); setDialog({ kind: 'edit', tenant }) }}>Editar</Button>
                  <Button type="button" variant={tenant.status === 'pending' ? 'primary' : 'secondary'} aria-label={`Convidar administrador de ${tenant.name}`} onClick={() => { setSuccess(''); setDialog({ kind: 'invite', tenant }) }}>
                    Convidar administrador
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </section>

      {dialog?.kind === 'edit' ? (
        <EditTenantDialog
          tenant={dialog.tenant}
          service={service}
          onSaved={(updated) => {
            setTenants((current) => (current ?? []).map((item) => (item.id === updated.id ? updated : item)))
            setSuccess(`Dados de ${updated.name} atualizados.`)
            setDialog(null)
          }}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'invite' ? (
        <InviteAdminDialog
          tenant={dialog.tenant}
          service={service}
          onDone={(message) => { setSuccess(message); setDialog(null) }}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </AppPageLayout>
  )
}
