import type { ReimbursementPolicy } from '../types'

// POST/PATCH/DELETE /policies, GET /policies/effective, GET /policies/audit e /policies/{id}/audit.
export type PolicyWriteInput = {
  nome: string
  vigente_desde: string
  // Omitir deixa o backend usar a versão 1.
  versao?: number
  ativa: boolean
}

export type PolicyPatchInput = Partial<Pick<ReimbursementPolicy, 'nome' | 'versao' | 'vigente_desde' | 'ativa'>>

// Documento de auditoria (MongoDB): quem fez o quê e o estado antes e depois.
export type AuditEntryDto = {
  user_id?: string
  policy_id?: string
  action?: string
  data?: string
  antes?: Record<string, unknown> | null
  depois?: Record<string, unknown> | null
}

export type AuditEntry = {
  key: string
  action: string
  date: string
  userId: string | null
  policyId: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

export const auditActionLabels: Record<string, string> = {
  criacao: 'Criação',
  edicao: 'Edição',
  desativacao: 'Desativação ou exclusão',
  regra_criacao: 'Regra criada',
  regra_edicao: 'Regra editada',
  regra_desativacao: 'Regra removida',
}

export const auditFieldLabels: Record<string, string> = {
  nome: 'Nome',
  versao: 'Versão',
  vigente_desde: 'Vigente desde',
  ativa: 'Ativa',
  category_id: 'Categoria',
  tipo: 'Tipo',
  valor: 'Valor',
  unidade: 'Unidade',
}

export function auditActionLabel(action: string) {
  if (auditActionLabels[action]) return auditActionLabels[action]
  const text = action.replace(/_/g, ' ').trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Ação'
}

export function auditEntryFromDto(dto: AuditEntryDto, index: number): AuditEntry {
  const date = dto.data ?? ''
  return {
    key: `${date}-${dto.action ?? ''}-${dto.policy_id ?? ''}-${index}`,
    action: dto.action ?? '',
    date,
    userId: dto.user_id ?? null,
    policyId: dto.policy_id ?? null,
    before: dto.antes ?? null,
    after: dto.depois ?? null,
  }
}

function formatAuditValue(value: unknown) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'sim' : 'não'
  return String(value)
}

// "Nome: A → B" para cada campo que mudou; na criação mostra os valores gravados.
export function describeAuditChanges(entry: AuditEntry): string[] {
  const before = entry.before ?? {}
  const after = entry.after ?? {}
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => !['id', 'policy_id', 'tenant_id'].includes(key))
  const lines: string[] = []
  for (const key of keys) {
    const label = auditFieldLabels[key] ?? key
    const oldValue = before[key]
    const newValue = after[key]
    if (entry.before === null) lines.push(`${label}: ${formatAuditValue(newValue)}`)
    else if (entry.after === null) lines.push(`${label}: ${formatAuditValue(oldValue)}`)
    else if (formatAuditValue(oldValue) !== formatAuditValue(newValue)) lines.push(`${label}: ${formatAuditValue(oldValue)} → ${formatAuditValue(newValue)}`)
  }
  return lines
}
