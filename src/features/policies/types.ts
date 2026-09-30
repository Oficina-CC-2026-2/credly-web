export const policyRuleTypes = [
  'limite_por_despesa',
  'limite_por_dia',
  'teto_por_viagem',
  'comprovante_obrigatorio',
  'categoria_nao_reembolsavel',
] as const

export type PolicyRuleType = typeof policyRuleTypes[number]

export type ReimbursementPolicy = {
  id: string
  tenant_id: string
  nome: string
  versao: number
  vigente_desde: string
  ativa: boolean
}

export type PolicyRule = {
  id: string
  policy_id: string
  category_id: string
  tipo: PolicyRuleType
  valor: string | null
  unidade: 'BRL'
}

export type PolicyRuleWrite = {
  category_id: string
  tipo: PolicyRuleType
  valor: string | null
  unidade: 'BRL'
}

export type PolicyRulePatch = Partial<PolicyRuleWrite>

export const policyRuleLabels: Record<PolicyRuleType, string> = {
  limite_por_despesa: 'Limite por despesa',
  limite_por_dia: 'Limite por dia',
  teto_por_viagem: 'Teto por viagem',
  comprovante_obrigatorio: 'Comprovante obrigatório',
  categoria_nao_reembolsavel: 'Categoria não reembolsável',
}
