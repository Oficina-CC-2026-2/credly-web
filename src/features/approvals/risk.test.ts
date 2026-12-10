import { describe, expect, it } from 'vitest'
import { ApiError } from '../auth/services/auth-errors'
import { describeAlert, formatAccessKey, highestSeverity, isPendingExpensesConflict, isRejectedExpenseConflict, riskAlertCatalog, sortAlerts, tripHasRisk, tripRiskSummary } from './risk'
import { expenseStatus } from './format'

// Todos os códigos que o servidor pode devolver em antifraud.risk_alerts[].code
// (credly-server: antifraud.py + ocr_validation.py + ocr_extraction.py).
const SERVER_CODES = [
  'divergencia_valor', 'divergencia_categoria', 'divergencia_data',
  'duplicidade_chave_nfce', 'duplicidade_cnpj_data_valor',
  'leitura_da_nota_falhou', 'arquivo_alterado_apos_registro',
  'texto_ocr_vazio', 'valor_ausente_ou_zerado', 'valor_invalido', 'data_formato_invalido',
  'data_ausente', 'data_no_futuro', 'cnpj_invalido_digito_verificador', 'cnpj_ausente',
  'categoria_fora_do_catalogo',
  'json_llm_invalido', 'campos_fora_do_esquema', 'possivel_injecao_prompt', 'valor_nao_encontrado_no_texto',
]

describe('catálogo de alertas de risco', () => {
  it.each(SERVER_CODES)('mapeia %s para um texto em português, sem cair no código cru', (code) => {
    const view = describeAlert({ code, message: 'texto da API', details: {} })
    expect(riskAlertCatalog[code]).toBeDefined()
    expect(view.title).not.toBe('texto da API')
    expect(view.title).not.toContain('_')
    expect(view.hint).toBeTruthy()
  })

  it('código novo usa a mensagem pronta da API e severidade de atenção', () => {
    const view = describeAlert({ code: 'alerta_novo_do_servidor', message: 'Algo novo aconteceu', details: {} })
    expect(view).toMatchObject({ title: 'Algo novo aconteceu', severity: 'medio', hint: null })
  })

  it('código novo sem mensagem vira o código em texto corrido', () => {
    expect(describeAlert({ code: 'outro_alerta', message: '  ', details: {} }).title).toBe('Outro alerta')
  })

  it('divergência de valor mostra o informado e o lido; na SEFAZ cita o total da NFC-e', () => {
    const ocr = describeAlert({ code: 'divergencia_valor', message: '', details: { declared: '1500.00', read: '139.75', source: 'ocr' } })
    expect(ocr.facts.map((fact) => [fact.label, fact.value.replace(/\s/g, ' ')])).toEqual([
      ['Informado pelo colaborador', 'R$ 1.500,00'],
      ['Lido na nota', 'R$ 139,75'],
    ])
    const sefaz = describeAlert({ code: 'divergencia_valor', message: '', details: { declared: '100.00', read: '120.00', source: 'sefaz' } })
    expect(sefaz.facts[1].label).toBe('Total da NFC-e na SEFAZ')
  })

  it('divergência de categoria e de data mostram os dois lados', () => {
    expect(describeAlert({ code: 'divergencia_categoria', message: '', details: { declared_name: 'Outros', read_name: 'Alimentação' } }).facts)
      .toEqual([{ label: 'Informada pelo colaborador', value: 'Outros' }, { label: 'Sugerida pela nota', value: 'Alimentação' }])
    expect(describeAlert({ code: 'divergencia_data', message: '', details: { declared: '2026-12-08', read: '2026-12-01' } }).facts)
      .toEqual([{ label: 'Informada pelo colaborador', value: '08/12/2026' }, { label: 'Lida na nota', value: '01/12/2026' }])
  })

  it('duplicidade aponta as outras despesas; ignora entradas sem viagem', () => {
    const view = describeAlert({
      code: 'duplicidade_chave_nfce',
      message: '',
      details: { matches: [{ expense_id: 'e1', trip_id: 't1', amount: '120.00', expense_date: '2026-12-08' }, { expense_id: 'e2' }, null] },
    })
    expect(view.matches).toHaveLength(1)
    expect(view.matches[0]).toMatchObject({ expenseId: 'e1', tripId: 't1', date: '08/12/2026' })
  })

  it('ordena do mais grave ao menos grave e acha a maior severidade', () => {
    const alerts = [
      { code: 'data_ausente', message: '', details: {} },
      { code: 'divergencia_categoria', message: '', details: {} },
      { code: 'divergencia_valor', message: '', details: {} },
    ]
    expect(sortAlerts(alerts).map((alert) => alert.code)).toEqual(['divergencia_valor', 'divergencia_categoria', 'data_ausente'])
    expect(highestSeverity(alerts)).toBe('alto')
    expect(highestSeverity([])).toBeNull()
  })
})

describe('resumo da viagem', () => {
  it('diz quantos alertas e correções há; sem sinais não diz nada', () => {
    expect(tripRiskSummary({ requiresReview: true, expensesToReview: 1, correctedExpenses: 1, alertCount: 2 })).toBe('2 alertas de risco · 1 despesa corrigida')
    expect(tripRiskSummary({ requiresReview: true, expensesToReview: 2, correctedExpenses: 0, alertCount: 0 })).toBe('2 despesas para revisar')
    expect(tripRiskSummary({ requiresReview: false, expensesToReview: 0, correctedExpenses: 0, alertCount: 0 })).toBeNull()
    expect(tripRiskSummary(null)).toBeNull()
    expect(tripHasRisk({ requiresReview: false, expensesToReview: 0, correctedExpenses: 0, alertCount: 0 })).toBe(false)
    expect(tripHasRisk({ requiresReview: false, expensesToReview: 0, correctedExpenses: 1, alertCount: 0 })).toBe(true)
  })
})

describe('textos auxiliares', () => {
  it('agrupa a chave de acesso em blocos de 4 dígitos', () => {
    expect(formatAccessKey('35261211222333000181650010000000111000000114')).toBe('3526 1211 2223 3300 0181 6500 1000 0000 1110 0000 0114')
    expect(formatAccessKey('curta')).toBe('curta')
  })

  it('reconhece o 409 de despesa pendente pelo código estável, com o texto do detail só como alternativa', () => {
    const pendingText = 'Há despesa com correção manual ou alerta antifraude sem decisão do gestor; aprove ou rejeite cada uma antes de decidir a viagem'
    // Com código: ele decide, mesmo que o texto mude.
    expect(isPendingExpensesConflict(new ApiError('Texto novo qualquer', 409, undefined, 'decisao_despesa_pendente'))).toBe(true)
    expect(isPendingExpensesConflict(new ApiError(pendingText, 409, undefined, 'decisao_despesa_rejeitada'))).toBe(false)
    expect(isPendingExpensesConflict(new ApiError('Viagem não está aguardando aprovação', 409, undefined, 'outro_codigo'))).toBe(false)
    // Servidor sem código: cai no texto do detail.
    expect(isPendingExpensesConflict(new ApiError(pendingText, 409))).toBe(true)
    expect(isPendingExpensesConflict(new ApiError('Há despesa rejeitada', 409))).toBe(false)
    expect(isPendingExpensesConflict(new ApiError('Viagem não está aguardando aprovação', 409))).toBe(false)
    // Só o 409 conta.
    expect(isPendingExpensesConflict(new ApiError(pendingText, 422))).toBe(false)
  })

  it('reconhece o 409 de despesa rejeitada pelo código ou, sem código, pelo texto', () => {
    expect(isRejectedExpenseConflict(new ApiError('qualquer', 409, undefined, 'decisao_despesa_rejeitada'))).toBe(true)
    expect(isRejectedExpenseConflict(new ApiError('Há despesa rejeitada; rejeite a viagem', 409))).toBe(true)
    expect(isRejectedExpenseConflict(new ApiError('Viagem não está aguardando aprovação', 409))).toBe(false)
    expect(isRejectedExpenseConflict(new ApiError('Há despesa rejeitada', 409, undefined, 'decisao_despesa_pendente'))).toBe(false)
  })

  it('status de despesa: revisao_aprovador tem rótulo próprio e status novo nunca vira "desconhecido"', () => {
    expect(expenseStatus('revisao_aprovador').label).toBe('Correção para decidir')
    expect(expenseStatus('revisao_aprovador').text).toContain('aguardando sua decisão')
    expect(expenseStatus('algo_novo').label).toBe('Registrada')
    expect(expenseStatus(undefined).label).toBe('Registrada')
  })
})
