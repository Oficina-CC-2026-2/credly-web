import { describe, expect, it } from 'vitest'
import { toRulePatch, toRuleWrite, validateRuleForm } from './validation'

const categoryId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

describe('validação de regras', () => {
  it('aceita UUID e dinheiro positivo com duas casas', () => {
    expect(validateRuleForm({
      categoryId,
      type: 'limite_por_despesa',
      value: '80,50',
    })).toEqual({})

    expect(toRuleWrite({
      categoryId,
      type: 'limite_por_despesa',
      value: '80,50',
    })).toEqual({
      category_id: categoryId,
      tipo: 'limite_por_despesa',
      valor: '80.50',
      unidade: 'BRL',
    })
  })

  it('não envia valor para categoria não reembolsável', () => {
    expect(toRuleWrite({
      categoryId,
      type: 'categoria_nao_reembolsavel',
      value: '999',
    }).valor).toBeNull()
  })

  it('gera PATCH mínimo e omite null ao mudar para categoria não reembolsável', () => {
    const current = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      policy_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      category_id: categoryId,
      tipo: 'limite_por_despesa' as const,
      valor: '80.00',
      unidade: 'BRL' as const,
    }

    expect(toRulePatch(current, {
      category_id: categoryId,
      tipo: 'categoria_nao_reembolsavel',
      valor: null,
      unidade: 'BRL',
    })).toEqual({ tipo: 'categoria_nao_reembolsavel' })
  })

  it.each(['0', '-1', '10.999', 'texto'])('rejeita valor incompatível: %s', (value) => {
    expect(validateRuleForm({ categoryId, type: 'limite_por_dia', value }).value).toBeTruthy()
  })
})
