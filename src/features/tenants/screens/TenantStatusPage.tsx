import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { tenantService, type TenantService } from '../services/tenant-service'
import { tenantStatusLabels, type TenantDetails, type TenantStatus } from '../types'
import '../tenants.css'

export function TenantStatusPage({ service = tenantService }: { service?: TenantService }) {
  const [tenants, setTenants] = useState<TenantDetails[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [target, setTarget] = useState<TenantDetails | null>(null)
  const [updating, setUpdating] = useState(false)
  const dialogRef = useRef<HTMLElement>(null)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setTenants(await service.listTenants()) } catch (reason) { setError(userFacingError(reason)) }
    finally { setLoading(false) }
  }, [service])

  useEffect(() => { const timer = globalThis.setTimeout(() => { void load() }, 0); return () => globalThis.clearTimeout(timer) }, [load])
  useEffect(() => { if (target) dialogRef.current?.focus() }, [target])

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    const digits = search.replace(/\D/g, '')
    return tenants.filter((tenant) => !query || tenant.name.toLocaleLowerCase('pt-BR').includes(query) || Boolean(digits && tenant.cnpj.includes(digits)))
  }, [search, tenants])

  async function confirm(event: FormEvent) {
    event.preventDefault()
    if (!target || target.status === 'pending') return
    const nextStatus: TenantStatus = target.status === 'active' ? 'suspended' : 'active'
    setUpdating(true); setError(''); setSuccess('')
    try {
      const updated = await service.updateTenantStatus(target.id, nextStatus)
      setTenants((items) => items.map((item) => item.id === updated.id ? updated : item))
      setSuccess(`${updated.name} foi ${updated.status === 'active' ? 'reativada' : 'suspensa'} com sucesso.`)
      setTarget(null)
    } catch (reason) { setError(userFacingError(reason)) }
    finally { setUpdating(false) }
  }

  return (
    <AppPageLayout eyebrow="Sprint 3 · S3-07" title="Gestão de tenants" description="Consulte empresas e controle seu status como Super Admin.">
      <FeedbackMessage tone="success">{success}</FeedbackMessage><FeedbackMessage tone="error">{error}</FeedbackMessage>
      <section className="settings-card" aria-labelledby="tenant-list-title">
        <div className="section-heading"><div><p className="section-eyebrow">Plataforma</p><h2 id="tenant-list-title">Empresas cadastradas</h2></div><Button type="button" variant="secondary" onClick={() => void load()} disabled={loading}>Atualizar</Button></div>
        <div className="field-group search-field"><label htmlFor="tenant-search">Buscar por nome ou CNPJ</label><input id="tenant-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Digite o nome ou CNPJ" /></div>
        {loading ? <div className="panel-state" aria-busy="true"><p role="status">Carregando tenants…</p></div> : filtered.length === 0 ? <div className="empty-state" role="status"><strong>Nenhum tenant encontrado</strong><p>Revise o termo da busca ou atualize a listagem.</p></div> : (
          <div className="tenant-list">{filtered.map((tenant) => (
            <article key={tenant.id} className="tenant-row">
              <div><span className={`status-badge status-badge--${tenant.status}`}>{tenantStatusLabels[tenant.status]}</span><h3>{tenant.name}</h3><p>CNPJ {tenant.cnpj} · Plano {tenant.plan}</p></div>
              {tenant.status === 'pending'
                // Reativar uma empresa pendente a ativaria antes de o primeiro admin aceitar o convite.
                ? <p className="tenant-pending-note">Aguardando o aceite do convite do primeiro administrador.</p>
                : <Button type="button" variant="secondary" onClick={() => setTarget(tenant)}>{tenant.status === 'active' ? 'Suspender' : 'Reativar'}</Button>}
            </article>
          ))}</div>
        )}
      </section>
      {target ? <div className="dialog-backdrop"><section ref={dialogRef} className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="tenant-status-dialog-title" tabIndex={-1} onKeyDown={(event) => { if (event.key === 'Escape' && !updating) setTarget(null) }}><h2 id="tenant-status-dialog-title">{target.status === 'active' ? 'Suspender' : 'Reativar'} {target.name}?</h2><p>{target.status === 'active' ? 'Usuários dessa empresa poderão perder acesso quando o backend aplicar a suspensão.' : 'O acesso poderá ser restabelecido conforme as regras do backend.'}</p><form className="form-actions" onSubmit={(event) => void confirm(event)}><Button type="button" variant="secondary" disabled={updating} onClick={() => setTarget(null)}>Cancelar</Button><Button type="submit" loading={updating}>Confirmar {target.status === 'active' ? 'suspensão' : 'reativação'}</Button></form></section></div> : null}
    </AppPageLayout>
  )
}
