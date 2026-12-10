import { useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { ModalDialog } from '../../../components/ModalDialog'
import { privacyExportError } from '../../privacy/privacy-error'
import { PRIVACY_REASON_MAX } from '../../privacy/privacy-service'
import { userFacingError } from '../../sprint3/error-message'
import { ANONYMIZE_REASON_MAX } from '../services/user-admin-service'
import { managedRoleLabels, managedRoles, type ManagedRole, type ManagedUser, type UserUpdate } from '../types'

type EditUserDialogProps = {
  user: ManagedUser
  isSelf: boolean
  onSave: (update: UserUpdate) => Promise<void>
  onClose: () => void
}

export function EditUserDialog({ user, isSelf, onSave, onClose }: EditUserDialogProps) {
  const [name, setName] = useState(user.name)
  const [role, setRole] = useState<ManagedRole>(user.role)
  const [nameError, setNameError] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) { setNameError('Informe o nome.'); return }
    setNameError('')
    const update: UserUpdate = {}
    if (trimmed !== user.name) update.name = trimmed
    if (role !== user.role) update.role = role
    if (Object.keys(update).length === 0) { onClose(); return }
    setSaving(true); setError('')
    try {
      await onSave(update)
    } catch (reason) {
      setError(userFacingError(reason))
      setSaving(false)
    }
  }

  return (
    <ModalDialog title={`Editar ${user.name}`} busy={saving} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <div className="field-group">
          <label htmlFor="edit-user-name">Nome</label>
          <input id="edit-user-name" value={name} maxLength={200} onChange={(event) => { setName(event.target.value); setNameError('') }} aria-invalid={Boolean(nameError)} disabled={saving} />
          {nameError ? <p className="field-error" role="alert">{nameError}</p> : null}
        </div>
        <div className="field-group">
          <label htmlFor="edit-user-role">Perfil</label>
          <select id="edit-user-role" value={role} onChange={(event) => setRole(event.target.value as ManagedRole)} disabled={saving || isSelf}>
            {managedRoles.map((item) => <option key={item} value={item}>{managedRoleLabels[item]}</option>)}
          </select>
          {isSelf ? <small>Você não pode alterar o próprio perfil.</small> : null}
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

type DeactivateUserDialogProps = {
  user: ManagedUser
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function DeactivateUserDialog({ user, onConfirm, onClose }: DeactivateUserDialogProps) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true); setError('')
    try {
      await onConfirm()
    } catch (reason) {
      setError(userFacingError(reason))
      setBusy(false)
    }
  }

  return (
    <ModalDialog title={`Desativar ${user.name}?`} role="alertdialog" busy={busy} onClose={onClose}>
      <p>A pessoa perde o acesso ao Credly. As viagens e despesas dela continuam registradas.</p>
      <FeedbackMessage tone="error">{error}</FeedbackMessage>
      <div className="form-actions">
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="button" loading={busy} onClick={() => void confirm()}>Confirmar desativação</Button>
      </div>
    </ModalDialog>
  )
}

type AnonymizeUserDialogProps = {
  user: ManagedUser
  onConfirm: (reason: string) => Promise<void>
  onClose: () => void
}

export function AnonymizeUserDialog({ user, onConfirm, onClose }: AnonymizeUserDialogProps) {
  const [reason, setReason] = useState('')
  const [understood, setUnderstood] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function confirm(event: FormEvent) {
    event.preventDefault()
    if (!understood || busy) return
    setBusy(true); setError('')
    try {
      await onConfirm(reason)
    } catch (reason_) {
      setError(userFacingError(reason_))
      setBusy(false)
    }
  }

  return (
    <ModalDialog title={`Anonimizar ${user.name}?`} role="alertdialog" busy={busy} onClose={onClose}>
      <p>
        LGPD: nome, e-mail e demais dados pessoais são trocados por valores anônimos. Viagens, despesas e notas
        continuam pelo prazo fiscal, sem vínculo com a pessoa. <strong>A ação é irreversível.</strong>
      </p>
      <form onSubmit={(event) => void confirm(event)}>
        <div className="field-group">
          <label htmlFor="anonymize-reason">Motivo (opcional)</label>
          <textarea
            id="anonymize-reason"
            rows={3}
            value={reason}
            maxLength={ANONYMIZE_REASON_MAX}
            onChange={(event) => setReason(event.target.value)}
            disabled={busy}
            placeholder="Ex.: pedido do titular por e-mail em 10/11/2026"
          />
          <small>Registrado na auditoria de privacidade, até {ANONYMIZE_REASON_MAX} caracteres.</small>
        </div>
        <label className="confirm-check">
          <input type="checkbox" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} disabled={busy} />
          Entendo que esta ação é irreversível
        </label>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy} disabled={!understood}>Anonimizar usuário</Button>
        </div>
      </form>
    </ModalDialog>
  )
}

type ExportUserDataDialogProps = {
  user: ManagedUser
  // `motivo` já aparado; undefined quando o campo ficou vazio.
  onExport: (motivo: string | undefined) => Promise<void>
  onClose: () => void
}

// Exportação dos dados pessoais de uma pessoa da empresa, a pedido dela (LGPD, direito de acesso).
export function ExportUserDataDialog({ user, onExport, onClose }: ExportUserDataDialogProps) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      await onExport(motivo.trim() || undefined)
    } catch (reason) {
      setError(privacyExportError(reason, 'user'))
      setBusy(false)
    }
  }

  return (
    <ModalDialog title={`Exportar dados de ${user.name}`} busy={busy} onClose={onClose} className="export-user-dialog">
      <p>
        Exportação a pedido do titular (LGPD): gera um arquivo JSON com os dados pessoais dessa pessoa, inclusive CPF,
        telefone e chave PIX. Vale para qualquer pessoa da empresa, mesmo desativada ou anonimizada.
      </p>
      <p>
        Entregue o arquivo só ao titular, por um canal seguro. A exportação fica registrada na auditoria de
        privacidade, com o seu nome e o motivo informado.
      </p>
      <form onSubmit={(event) => void submit(event)}>
        <div className="field-group">
          <label htmlFor="export-user-reason">Motivo ou protocolo do pedido (opcional)</label>
          <textarea
            id="export-user-reason"
            rows={3}
            value={motivo}
            maxLength={PRIVACY_REASON_MAX}
            onChange={(event) => setMotivo(event.target.value)}
            disabled={busy}
            aria-describedby="export-user-reason-count"
            placeholder="Ex.: protocolo 2026-0412, pedido do titular por e-mail"
          />
          <small id="export-user-reason-count">{`${motivo.length}/${PRIVACY_REASON_MAX} caracteres`}</small>
        </div>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Baixar dados</Button>
        </div>
      </form>
    </ModalDialog>
  )
}
