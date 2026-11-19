import { useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { ModalDialog } from '../../../components/ModalDialog'
import { userFacingError } from '../../sprint3/error-message'
import type { ReimbursementPolicy } from '../types'
import type { PolicyPatchInput, PolicyWriteInput } from './types'

type PolicyFormDialogProps = {
  // Sem `policy` é uma criação; com `policy`, a edição envia só os campos alterados.
  policy: ReimbursementPolicy | null
  // Versão sugerida na criação: o backend recusa (409) repetir uma versão já existente.
  nextVersion?: number
  onCreate: (input: PolicyWriteInput) => Promise<void>
  onUpdate: (policyId: string, input: PolicyPatchInput) => Promise<void>
  onClose: () => void
}

type Errors = { nome?: string; vigente_desde?: string; versao?: string }

export function PolicyFormDialog({ policy, nextVersion, onCreate, onUpdate, onClose }: PolicyFormDialogProps) {
  const [nome, setNome] = useState(policy?.nome ?? '')
  const [vigenteDesde, setVigenteDesde] = useState(policy?.vigente_desde ?? '')
  const [versao, setVersao] = useState(policy ? String(policy.versao) : nextVersion ? String(nextVersion) : '')
  const [ativa, setAtiva] = useState(policy?.ativa ?? false)
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const versionNumber = versao.trim() === '' ? undefined : Number(versao)
    const nextErrors: Errors = {
      nome: nome.trim() ? (nome.trim().length > 200 ? 'O nome pode ter no máximo 200 caracteres.' : undefined) : 'Informe o nome da política.',
      vigente_desde: /^\d{4}-\d{2}-\d{2}$/.test(vigenteDesde) ? undefined : 'Informe a data de início da vigência.',
      versao: versionNumber !== undefined && (!Number.isInteger(versionNumber) || versionNumber < 1) ? 'A versão deve ser um número inteiro maior que zero.' : undefined,
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return
    setError('')

    let action: () => Promise<void>
    if (policy) {
      const changes: PolicyPatchInput = {}
      if (nome.trim() !== policy.nome) changes.nome = nome.trim()
      if (vigenteDesde !== policy.vigente_desde) changes.vigente_desde = vigenteDesde
      if (versionNumber !== undefined && versionNumber !== policy.versao) changes.versao = versionNumber
      if (ativa !== policy.ativa) changes.ativa = ativa
      if (Object.keys(changes).length === 0) { onClose(); return }
      action = () => onUpdate(policy.id, changes)
    } else {
      action = () => onCreate({ nome, vigente_desde: vigenteDesde, ativa, ...(versionNumber !== undefined ? { versao: versionNumber } : {}) })
    }
    setSaving(true)
    try {
      await action()
    } catch (reason) {
      setError(userFacingError(reason))
      setSaving(false)
    }
  }

  return (
    <ModalDialog title={policy ? `Editar ${policy.nome}` : 'Nova política'} busy={saving} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <div className="field-group">
          <label htmlFor="policy-form-nome">Nome</label>
          <input id="policy-form-nome" value={nome} maxLength={200} onChange={(event) => setNome(event.target.value)} aria-invalid={Boolean(errors.nome)} disabled={saving} />
          {errors.nome ? <p className="field-error" role="alert">{errors.nome}</p> : null}
        </div>
        <div className="field-group">
          <label htmlFor="policy-form-vigencia">Vigente desde</label>
          <input id="policy-form-vigencia" type="date" value={vigenteDesde} onChange={(event) => setVigenteDesde(event.target.value)} aria-invalid={Boolean(errors.vigente_desde)} disabled={saving} />
          {errors.vigente_desde ? <p className="field-error" role="alert">{errors.vigente_desde}</p> : null}
        </div>
        <div className="field-group">
          <label htmlFor="policy-form-versao">Versão{policy ? '' : ' (opcional)'}</label>
          <input id="policy-form-versao" type="number" min={1} step={1} value={versao} onChange={(event) => setVersao(event.target.value)} aria-invalid={Boolean(errors.versao)} disabled={saving} />
          {errors.versao ? <p className="field-error" role="alert">{errors.versao}</p> : <small>Cada versão é única por empresa; vazio usa a versão 1.</small>}
        </div>
        <label className="confirm-check">
          <input type="checkbox" checked={ativa} onChange={(event) => setAtiva(event.target.checked)} disabled={saving} />
          Política ativa
        </label>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        <div className="form-actions">
          <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={saving}>{policy ? 'Salvar' : 'Criar política'}</Button>
        </div>
      </form>
    </ModalDialog>
  )
}
