import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { ModalDialog } from '../../../components/ModalDialog'
import { formatDate } from '../../approvals/format'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { userAdminService } from '../../users/services/user-admin-service'
import type { ReimbursementPolicy } from '../types'
import { EffectivePolicyCard } from './EffectivePolicyCard'
import { PolicyAuditList } from './PolicyAuditList'
import { PolicyFormDialog } from './PolicyFormDialog'
import { policyAdminService, type PolicyAdminService } from './policy-admin-service'
import type { PolicyPatchInput, PolicyWriteInput } from './types'
import '../policy-admin.css'

type DialogState =
  | { kind: 'form'; policy: ReimbursementPolicy | null }
  | { kind: 'delete'; policy: ReimbursementPolicy }
  | null

// Padrão no escopo do módulo: um default inline seria uma função nova a cada render e,
// como `loadUserNames` é dependência do efeito, refaria GET /users sem parar.
const defaultLoadUserNames = () => userAdminService.listUsers()

type PolicyAdminPageProps = {
  service?: PolicyAdminService
  // Nomes para a auditoria; se falhar, a trilha mostra "Usuário não identificado".
  loadUserNames?: () => Promise<Array<{ id: string; name: string }>>
}

export function PolicyAdminPage({
  service = policyAdminService,
  loadUserNames = defaultLoadUserNames,
}: PolicyAdminPageProps) {
  const [policies, setPolicies] = useState<ReimbursementPolicy[] | null>(null)
  const [userNames, setUserNames] = useState<ReadonlyMap<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [dialog, setDialog] = useState<DialogState>(null)
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [auditKey, setAuditKey] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setPolicies(await service.listPolicies())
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

  useEffect(() => {
    let active = true
    void loadUserNames()
      .then((users) => { if (active) setUserNames(new Map(users.map((user) => [user.id, user.name]))) })
      .catch(() => undefined)
    return () => { active = false }
  }, [loadUserNames])

  async function refreshAfterChange(message: string) {
    setSuccess(message)
    setDialog(null)
    setAuditKey((key) => key + 1)
    await load()
  }

  async function create(input: PolicyWriteInput) {
    const created = await service.createPolicy(input)
    await refreshAfterChange(`Política ${created.nome} criada na versão ${created.versao}.`)
  }

  async function update(policyId: string, input: PolicyPatchInput) {
    const updated = await service.updatePolicy(policyId, input)
    await refreshAfterChange(`Política ${updated.nome} atualizada.`)
  }

  async function confirmDelete(policy: ReimbursementPolicy) {
    setDeleting(true)
    setDeleteError('')
    try {
      await service.deletePolicy(policy.id)
      await refreshAfterChange(`Política ${policy.nome} removida.`)
    } catch (reason) {
      setDeleteError(userFacingError(reason))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <AppPageLayout
      eyebrow="Políticas"
      title="Gestão de políticas"
      description="Crie, edite e remova versões da política de reembolso, consulte a vigente e acompanhe a auditoria."
      actions={(
        <>
          <Link className="text-link" to="/app/admin/policies">Regras por categoria</Link>
          <Button type="button" onClick={() => { setSuccess(''); setDialog({ kind: 'form', policy: null }) }}>Nova política</Button>
        </>
      )}
    >
      <FeedbackMessage tone="success">{success}</FeedbackMessage>

      <section className="settings-card" aria-labelledby="policy-admin-list-title">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Versões</p>
            <h2 id="policy-admin-list-title">Políticas do tenant</h2>
          </div>
          <Button type="button" variant="secondary" onClick={() => void load()} disabled={loading}>Atualizar</Button>
        </div>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        {loading && !policies ? (
          <div className="panel-state" aria-busy="true"><p role="status">Carregando políticas…</p></div>
        ) : policies && policies.length === 0 ? (
          <div className="empty-state" role="status">
            <strong>Nenhuma política cadastrada</strong>
            <p>Crie a primeira política para que as despesas passem a ser avaliadas.</p>
          </div>
        ) : policies ? (
          <ul className="policy-admin-list" aria-label="Versões da política" aria-busy={loading}>
            {policies.map((policy) => (
              <li key={policy.id}>
                <div>
                  <span className={`status-badge${policy.ativa ? '' : ' status-badge--pending'}`}>{policy.ativa ? 'Ativa' : 'Inativa'}</span>
                  <strong>{policy.nome}</strong>
                  <span>Versão {policy.versao} · vigente desde {formatDate(policy.vigente_desde)}</span>
                </div>
                <div className="table-actions">
                  <Button type="button" variant="secondary" aria-label={`Editar ${policy.nome} v${policy.versao}`} onClick={() => { setSuccess(''); setDialog({ kind: 'form', policy }) }}>Editar</Button>
                  <Button type="button" variant="secondary" aria-label={`Excluir ${policy.nome} v${policy.versao}`} onClick={() => { setSuccess(''); setDeleteError(''); setDialog({ kind: 'delete', policy }) }}>Excluir</Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <EffectivePolicyCard service={service} />
      <PolicyAuditList service={service} policies={policies ?? []} userNames={userNames} refreshKey={auditKey} />

      {dialog?.kind === 'form' ? (
        <PolicyFormDialog
          policy={dialog.policy}
          nextVersion={Math.max(0, ...(policies ?? []).map((item) => item.versao)) + 1}
          onCreate={create}
          onUpdate={update}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'delete' ? (
        <ModalDialog title={`Excluir ${dialog.policy.nome}?`} role="alertdialog" busy={deleting} onClose={() => setDialog(null)}>
          <p>
            A versão {dialog.policy.versao} e as regras dela são removidas. O backend recusa a exclusão de versões
            históricas, e a ação fica registrada na auditoria.
          </p>
          <FeedbackMessage tone="error">{deleteError}</FeedbackMessage>
          <div className="form-actions">
            <Button type="button" variant="secondary" disabled={deleting} onClick={() => setDialog(null)}>Cancelar</Button>
            <Button type="button" loading={deleting} onClick={() => void confirmDelete(dialog.policy)}>Confirmar exclusão</Button>
          </div>
        </ModalDialog>
      ) : null}
    </AppPageLayout>
  )
}
