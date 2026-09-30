import type {
  PolicyRule,
  PolicyRulePatch,
  PolicyRuleType,
  PolicyRuleWrite,
} from './types'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const moneyPattern = /^\d{1,12}(?:\.\d{1,2})?$/

export type RuleFormValues = {
  categoryId: string
  type: PolicyRuleType
  value: string
}

export type RuleFormErrors = Partial<Record<keyof RuleFormValues, string>>

export function validateRuleForm(values: RuleFormValues): RuleFormErrors {
  const errors: RuleFormErrors = {}
  if (!uuidPattern.test(values.categoryId.trim())) {
    errors.categoryId = 'Informe o UUID de uma categoria existente.'
  }

  if (values.type !== 'categoria_nao_reembolsavel') {
    const normalized = values.value.trim().replace(',', '.')
    if (!moneyPattern.test(normalized) || Number(normalized) <= 0) {
      errors.value = 'Informe um valor positivo com até duas casas decimais.'
    }
  }

  return errors
}

export function toRuleWrite(values: RuleFormValues): PolicyRuleWrite {
  const value = values.value.trim().replace(',', '.')
  return {
    category_id: values.categoryId.trim(),
    tipo: values.type,
    valor: values.type === 'categoria_nao_reembolsavel' ? null : value,
    unidade: 'BRL',
  }
}

export function toRulePatch(current: PolicyRule, next: PolicyRuleWrite): PolicyRulePatch {
  const patch: PolicyRulePatch = {}

  if (next.category_id !== current.category_id) patch.category_id = next.category_id
  if (next.tipo !== current.tipo) patch.tipo = next.tipo
  if (next.unidade !== current.unidade) patch.unidade = next.unidade

  // RuleUpdate rejects explicit null. Sending only the new type lets the server
  // normalize the value when the rule becomes non-reimbursable.
  if (
    next.tipo !== 'categoria_nao_reembolsavel' &&
    (next.valor !== current.valor || current.tipo === 'categoria_nao_reembolsavel')
  ) {
    patch.valor = next.valor ?? undefined
  }

  return patch
}
