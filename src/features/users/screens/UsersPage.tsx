import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { saveFile } from '../../../lib/download-file'
import { useAuth } from '../../auth/use-auth'
import { privacyService, type PrivacyService } from '../../privacy/privacy-service'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { CsvImportCard } from '../components/CsvImportCard'
import { InviteUserForm } from '../components/InviteUserForm'
import { InvitesList } from '../components/InvitesList'
import { AnonymizeUserDialog, DeactivateUserDialog, EditUserDialog, ExportUserDataDialog } from '../components/UserDialogs'
import { userAdminService, type UserAdminService } from '../services/user-admin-service'
import { managedRoleLabels, type ManagedUser, type UserUpdate } from '../types'
import '../users.css'

type DialogState =
  | { kind: 'edit'; user: ManagedUser }
  | { kind: 'deactivate'; user: ManagedUser }
  | { kind: 'anonymize'; user: ManagedUser }
  | { kind: 'export'; user: ManagedUser }
  | null

type UsersPageProps = {
  service?: UserAdminService
  // Exportação dos dados do titular (LGPD). Fica fora de UserAdminService para não ampliar a interface
  // que os testes de gestão de usuários já simulam.
  privacy?: Pick<PrivacyService, 'exportUserData'>
}

export function UsersPage({ service = userAdminService, privacy = privacyService }: UsersPageProps) {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState<ManagedUser[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<DialogState>(null)
  const [invitesKey, setInvitesKey] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setUsers(await service.listUsers())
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
    return (users ?? []).filter((item) => !query
      || item.name.toLocaleLowerCase('pt-BR').includes(query)
      || item.email.toLocaleLowerCase('pt-BR').includes(query))
  }, [search, users])

  function replaceUser(updated: ManagedUser) {
    setUsers((current) => (current ?? []).map((item) => (item.id === updated.id ? updated : item)))
  }

  async function saveEdit(target: ManagedUser, update: UserUpdate) {
    replaceUser(await service.updateUser(target.id, update))
    setDialog(null)
    setSuccess(`Dados de ${update.name ?? target.name} atualizados.`)
  }

  async function deactivate(target: ManagedUser) {
    await service.deactivateUser(target.id)
    replaceUser({ ...target, active: false })
    setDialog(null)
    setSuccess(`${target.name} foi desativado.`)
  }

  async function anonymize(target: ManagedUser, reason: string) {
    const updated = await service.anonymizeUser(target.id, reason)
    replaceUser(updated)
    setDialog(null)
    setSuccess('Dados pessoais anonimizados.')
  }

  async function exportData(target: ManagedUser, motivo: string | undefined) {
    const filename = saveFile(await privacy.exportUserData(target.id, motivo), `credly-dados-${target.id}.json`)
    setDialog(null)
    setSuccess(`Dados de ${target.name} exportados no arquivo ${filename}. Entregue-o só ao titular, por um canal seguro.`)
  }

  return (
    <AppPageLayout
      eyebrow="Equipe"
      title="Usuários"
      description="Convide pessoas, ajuste perfis, desative quem saiu e atenda pedidos de exportação e anonimização de dados (LGPD)."
    >
      <FeedbackMessage tone="success">{success}</FeedbackMessage>

      <InviteUserForm
        service={service}
        onInvited={() => { setSuccess(''); setInvitesKey((key) => key + 1) }}
      />
      <CsvImportCard
        service={service}
        onImported={() => { setSuccess(''); setInvitesKey((key) => key + 1) }}
      />

      <section className="settings-card" aria-labelledby="users-title">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Empresa</p>
            <h2 id="users-title">Equipe{users ? ` (${users.length})` : ''}</h2>
          </div>
          <Button type="button" variant="secondary" onClick={() => void load()} disabled={loading}>Atualizar</Button>
        </div>
        <div className="field-group search-field">
          <label htmlFor="user-search">Buscar por nome ou e-mail</label>
          <input id="user-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        {loading && !users ? (
          <div className="panel-state" aria-busy="true"><p role="status">Carregando usuários…</p></div>
        ) : users && filtered.length === 0 ? (
          <div className="empty-state" role="status">
            <strong>{users.length === 0 ? 'Nenhum usuário cadastrado' : 'Nenhum usuário encontrado'}</strong>
            <p>{users.length === 0 ? 'Convide a primeira pessoa pelo formulário acima.' : 'Revise o termo da busca.'}</p>
          </div>
        ) : users ? (
          <div className="rule-table-wrapper">
            <table className="rule-table" aria-busy={loading}>
              <caption className="sr-only">Usuários da empresa</caption>
              <thead>
                <tr>
                  <th scope="col">Nome</th>
                  <th scope="col">E-mail</th>
                  <th scope="col">Perfil</th>
                  <th scope="col">Situação</th>
                  <th scope="col"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const isSelf = item.id === currentUser?.id
                  return (
                    <tr key={item.id}>
                      <td>{item.name}{isSelf ? <small className="user-self"> (você)</small> : null}</td>
                      <td>{item.email}</td>
                      <td>{managedRoleLabels[item.role]}</td>
                      <td>
                        <span className={`status-badge${item.active ? '' : ' status-badge--suspended'}`}>{item.active ? 'Ativo' : 'Inativo'}</span>
                      </td>
                      <td>
                        <div className="table-actions">
                          <Button type="button" variant="secondary" aria-label={`Editar ${item.name}`} onClick={() => setDialog({ kind: 'edit', user: item })}>Editar</Button>
                          {item.active ? (
                            isSelf ? null : <Button type="button" variant="secondary" aria-label={`Desativar ${item.name}`} onClick={() => setDialog({ kind: 'deactivate', user: item })}>Desativar</Button>
                          ) : (
                            <Button type="button" variant="secondary" aria-label={`Anonimizar ${item.name}`} onClick={() => setDialog({ kind: 'anonymize', user: item })}>Anonimizar</Button>
                          )}
                          <Button type="button" variant="secondary" aria-label={`Exportar dados de ${item.name}`} onClick={() => setDialog({ kind: 'export', user: item })}>Exportar dados</Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <InvitesList service={service} refreshKey={invitesKey} />

      {dialog?.kind === 'edit' ? (
        <EditUserDialog
          user={dialog.user}
          isSelf={dialog.user.id === currentUser?.id}
          onSave={(update) => saveEdit(dialog.user, update)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'deactivate' ? (
        <DeactivateUserDialog user={dialog.user} onConfirm={() => deactivate(dialog.user)} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === 'anonymize' ? (
        <AnonymizeUserDialog user={dialog.user} onConfirm={(reason) => anonymize(dialog.user, reason)} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === 'export' ? (
        <ExportUserDataDialog user={dialog.user} onExport={(motivo) => exportData(dialog.user, motivo)} onClose={() => setDialog(null)} />
      ) : null}
    </AppPageLayout>
  )
}
