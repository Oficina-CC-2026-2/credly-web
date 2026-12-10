import { formatCnpj } from '../tenants/cnpj'
import { API_ERROR_CODES, type ApiError } from '../auth/services/auth-errors'
import { expenseStatus, formatCurrency, formatDate, isExpenseDecided } from './format'
import type { ExpenseRisk, RiskAlert, TripRisk } from './types'

// Códigos de `antifraud.risk_alerts[].code` que o servidor pode devolver (credly-server:
// app/modules/expenses/antifraud.py e app/domain/entities/ocr_validation.py). `code` é estável; o
// painel escolhe texto e severidade por ele e só cai na `message` da API para um código novo.

export type AlertSeverity = 'alto' | 'medio' | 'info'

export const severityLabels: Record<AlertSeverity, string> = {
  alto: 'Risco alto',
  medio: 'Atenção',
  info: 'Informativo',
}

type AlertDefinition = { title: string; hint: string; severity: AlertSeverity }

export const riskAlertCatalog: Record<string, AlertDefinition> = {
  // Antifraude: declarado x lido na nota.
  divergencia_valor: {
    title: 'O valor informado difere do valor da nota',
    hint: 'Confira o comprovante: o colaborador pode ter digitado ou corrigido um valor maior ou menor que o da nota.',
    severity: 'alto',
  },
  divergencia_categoria: {
    title: 'A categoria informada difere da sugerida pela nota',
    hint: 'A leitura da nota sugeriu outra categoria. Veja se a despesa foi lançada no grupo certo.',
    severity: 'medio',
  },
  divergencia_data: {
    title: 'A data informada difere da data da nota',
    hint: 'A data lida na nota não é a mesma que o colaborador informou.',
    severity: 'medio',
  },
  // Antifraude: duplicidade.
  duplicidade_chave_nfce: {
    title: 'Esta NFC-e já foi usada em outra despesa',
    hint: 'A mesma chave de acesso aparece em outra despesa da empresa. Pode ser reembolso em duplicidade.',
    severity: 'alto',
  },
  duplicidade_cnpj_data_valor: {
    title: 'Outra despesa tem o mesmo emitente, data e valor',
    hint: 'CNPJ, data e valor iguais aos de outra despesa da empresa. Pode ser a mesma compra lançada duas vezes.',
    severity: 'alto',
  },
  leitura_da_nota_falhou: {
    title: 'A leitura automática da nota falhou',
    hint: 'Ninguém conferiu o valor informado com o comprovante. Abra a nota e confira antes de decidir.',
    severity: 'medio',
  },
  arquivo_alterado_apos_registro: {
    title: 'O arquivo da nota mudou depois do registro',
    hint: 'O arquivo lido pela leitura automática não é o mesmo que foi enviado com a despesa.',
    severity: 'alto',
  },
  // Alertas da leitura da nota (OCR).
  texto_ocr_vazio: {
    title: 'A leitura não encontrou texto na nota',
    hint: 'A imagem pode estar ilegível ou em branco. Confira o comprovante.',
    severity: 'medio',
  },
  valor_ausente_ou_zerado: {
    title: 'O valor não foi encontrado na nota',
    hint: 'A leitura não achou um valor válido no comprovante.',
    severity: 'medio',
  },
  valor_invalido: {
    title: 'O valor lido na nota é inválido',
    hint: 'O valor que a leitura encontrou não pôde ser interpretado.',
    severity: 'medio',
  },
  valor_nao_encontrado_no_texto: {
    title: 'O valor lido não aparece no texto da nota',
    hint: 'A leitura descartou um valor que não consta no texto do comprovante. Confira o valor na nota.',
    severity: 'alto',
  },
  data_formato_invalido: {
    title: 'A data lida na nota tem formato inválido',
    hint: 'A leitura não conseguiu interpretar a data do comprovante.',
    severity: 'medio',
  },
  data_ausente: {
    title: 'A data não foi encontrada na nota',
    hint: 'A leitura não achou a data de emissão no comprovante.',
    severity: 'info',
  },
  data_no_futuro: {
    title: 'A data lida na nota está no futuro',
    hint: 'Uma nota não pode ter data posterior a hoje. Confira o comprovante.',
    severity: 'alto',
  },
  cnpj_invalido_digito_verificador: {
    title: 'O CNPJ lido na nota é inválido',
    hint: 'O dígito verificador do CNPJ não confere: a leitura pode ter errado, ou a nota pode ser falsa.',
    severity: 'alto',
  },
  cnpj_ausente: {
    title: 'O CNPJ do emitente não foi encontrado na nota',
    hint: 'Sem CNPJ não dá para conferir quem emitiu o comprovante.',
    severity: 'medio',
  },
  categoria_fora_do_catalogo: {
    title: 'A categoria sugerida pela leitura não existe na empresa',
    hint: 'A leitura sugeriu uma categoria que não está no catálogo da empresa.',
    severity: 'info',
  },
  json_llm_invalido: {
    title: 'A resposta da leitura automática veio inválida',
    hint: 'A leitura da nota não produziu dados utilizáveis. Confira o comprovante.',
    severity: 'medio',
  },
  campos_fora_do_esquema: {
    title: 'A leitura devolveu campos inesperados',
    hint: 'Os campos extras foram ignorados. Confira os dados lidos com o comprovante.',
    severity: 'info',
  },
  possivel_injecao_prompt: {
    title: 'A nota tem texto que parece instrução à leitura automática',
    hint: 'Alguém pode ter tentado manipular a leitura da nota. Trate como suspeita e confira o comprovante.',
    severity: 'alto',
  },
  // O servidor omite este (o divergencia_valor o substitui); fica aqui por segurança.
  divergencia_valor_digitado: {
    title: 'O valor informado difere do valor da nota',
    hint: 'Confira o comprovante.',
    severity: 'alto',
  },
}

const sentenceCase = (code: string) => {
  const text = code.replace(/_/g, ' ').trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Alerta de risco'
}

export type DescribedAlert = {
  code: string
  severity: AlertSeverity
  title: string
  hint: string | null
  // Linhas "rótulo: valor" montadas dos `details` do alerta.
  facts: { label: string; value: string }[]
  // Outras despesas citadas pelos alertas de duplicidade.
  matches: { expenseId: string; tripId: string; amount: string; date: string }[]
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function money(value: unknown): string | null {
  const raw = text(value)
  if (!raw) return null
  const formatted = formatCurrency(raw)
  return formatted === '—' ? raw : formatted
}

function day(value: unknown): string | null {
  const raw = text(value)
  return raw ? formatDate(raw) : null
}

function matchesOf(details: Record<string, unknown>) {
  const list = Array.isArray(details.matches) ? details.matches : []
  return list.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const entry = item as Record<string, unknown>
    const expenseId = text(entry.expense_id)
    const tripId = text(entry.trip_id)
    if (!expenseId || !tripId) return []
    return [{ expenseId, tripId, amount: money(entry.amount) ?? '—', date: day(entry.expense_date) ?? '—' }]
  })
}

export function describeAlert(alert: RiskAlert): DescribedAlert {
  const known = riskAlertCatalog[alert.code]
  const details = alert.details ?? {}
  const facts: DescribedAlert['facts'] = []
  const push = (label: string, value: string | null) => { if (value) facts.push({ label, value }) }
  const bySefaz = details.source === 'sefaz'

  switch (alert.code) {
    case 'divergencia_valor':
      push('Informado pelo colaborador', money(details.declared))
      push(bySefaz ? 'Total da NFC-e na SEFAZ' : 'Lido na nota', money(details.read))
      break
    case 'divergencia_categoria':
      push('Informada pelo colaborador', text(details.declared_name))
      push('Sugerida pela nota', text(details.read_name))
      break
    case 'divergencia_data':
      push('Informada pelo colaborador', day(details.declared))
      push(bySefaz ? 'Emissão na SEFAZ' : 'Lida na nota', day(details.read))
      break
    case 'arquivo_alterado_apos_registro':
      push('Arquivo registrado (SHA-256)', shortHash(details.registered_sha256))
      push('Arquivo lido (SHA-256)', shortHash(details.read_sha256))
      break
    default:
      break
  }

  return {
    code: alert.code,
    severity: known?.severity ?? 'medio',
    // Código novo: a mensagem pronta da API vale mais que o código humanizado.
    title: known?.title ?? (alert.message.trim() || sentenceCase(alert.code)),
    hint: known?.hint ?? null,
    facts,
    matches: alert.code.startsWith('duplicidade_') ? matchesOf(details) : [],
  }
}

function shortHash(value: unknown): string | null {
  const raw = text(value)
  return raw ? `${raw.slice(0, 12)}…` : null
}

const severityRank: Record<AlertSeverity, number> = { alto: 3, medio: 2, info: 1 }

export function highestSeverity(alerts: readonly RiskAlert[]): AlertSeverity | null {
  let top: AlertSeverity | null = null
  for (const alert of alerts) {
    const severity = riskAlertCatalog[alert.code]?.severity ?? 'medio'
    if (top === null || severityRank[severity] > severityRank[top]) top = severity
  }
  return top
}

// Alertas ordenados do mais grave para o menos grave, mantendo a ordem da API entre iguais.
export function sortAlerts(alerts: readonly RiskAlert[]): RiskAlert[] {
  return alerts
    .map((alert, index) => ({ alert, index, rank: severityRank[riskAlertCatalog[alert.code]?.severity ?? 'medio'] }))
    .sort((a, b) => b.rank - a.rank || a.index - b.index)
    .map((entry) => entry.alert)
}

export function hasRiskSignals(risk: ExpenseRisk | null | undefined): boolean {
  return Boolean(risk && (risk.requiresReview || risk.alerts.length > 0 || risk.corrections.length > 0))
}

// A situação e a política de uma despesa não dizem se ela é arriscada: uma nota duplicada chega com
// `expense_status: "validado"` e `policy_status: "conforme"`, e o risco está só em `antifraud`.
// Estes textos fazem o painel dizer isso em vez de rotular a despesa como limpa.

// Selo de risco da despesa ("Risco: 1 alerta de risco · requer sua revisão"); null quando não há sinal.
export function expenseRiskBadge(risk: ExpenseRisk | null | undefined): string | null {
  if (!risk || !hasRiskSignals(risk)) return null
  const parts: string[] = []
  const alerts = risk.alerts.length
  if (alerts > 0) parts.push(`${alerts} ${alerts === 1 ? 'alerta' : 'alertas'}`)
  if (risk.corrections.length > 0) parts.push(risk.corrections.length === 1 ? 'correção do colaborador' : `${risk.corrections.length} correções do colaborador`)
  if (risk.requiresReview) parts.push('requer sua revisão')
  return `Risco: ${parts.join(' · ')}`
}

// "Conforme a política" vale só para as regras de política. Havendo sinal de risco, o texto diz isso.
export function policyConformeLabel(risk: ExpenseRisk | null | undefined, plain: string): string {
  if (!risk || !hasRiskSignals(risk)) return plain
  // Já decidida pelo gestor, o sinal fica no histórico em vez de pedir conferência de novo.
  return risk.requiresReview ? `${plain}, mas há risco a conferir` : `${plain}, com sinal de risco registrado`
}

// Frase da situação da despesa. Com sinal de risco e sem decisão do gestor, não repete "registrada"
// como se estivesse tudo certo.
export function expenseStatusText(status: string | null | undefined, risk: ExpenseRisk | null | undefined): string {
  if (hasRiskSignals(risk) && !isExpenseDecided(status) && status !== 'revisao_aprovador') {
    return 'Registrada, com sinal de risco aguardando sua revisão'
  }
  return expenseStatus(status).text
}

// Resumo curto da viagem para cartão e fila ("2 alertas de risco · 1 despesa corrigida").
export function tripRiskSummary(risk: TripRisk | null | undefined): string | null {
  if (!risk) return null
  const parts: string[] = []
  if (risk.alertCount > 0) parts.push(`${risk.alertCount} ${risk.alertCount === 1 ? 'alerta de risco' : 'alertas de risco'}`)
  if (risk.correctedExpenses > 0) parts.push(`${risk.correctedExpenses} ${risk.correctedExpenses === 1 ? 'despesa corrigida' : 'despesas corrigidas'}`)
  if (parts.length === 0 && risk.expensesToReview > 0) {
    parts.push(`${risk.expensesToReview} ${risk.expensesToReview === 1 ? 'despesa' : 'despesas'} para revisar`)
  }
  return parts.length ? parts.join(' · ') : null
}

export function tripHasRisk(risk: TripRisk | null | undefined): boolean {
  return Boolean(risk && (risk.requiresReview || risk.alertCount > 0 || risk.correctedExpenses > 0))
}

// Chave de acesso da NFC-e em grupos de 4 dígitos, como vem impressa na nota.
export function formatAccessKey(key: string): string {
  const digits = key.replace(/\D/g, '')
  return digits.length === 44 ? digits.replace(/(\d{4})(?=\d)/g, '$1 ') : key
}

export function formatIssuerCnpj(value: string): string {
  return formatCnpj(value)
}

// Os 409 de POST /trips/{id}/approve que não são "outro gestor já decidiu":
// - `decisao_despesa_pendente`: há despesa com correção manual ou alerta antifraude sem decisão do
//   gestor (detail: "Há despesa com correção manual ou alerta antifraude sem decisão do gestor; aprove
//   ou rejeite cada uma antes de decidir a viagem"). O aprovador precisa ir às despesas pendentes;
// - `decisao_despesa_rejeitada`: há despesa rejeitada (detail: "Há despesa rejeitada; ...").
// O código estável é o que decide. Servidor sem o código (ou erro que chegou sem ele) cai no texto do
// `detail`, que é só uma alternativa enquanto o código não existir em todo lugar. Os demais 409
// ("Viagem não está aguardando aprovação") seguem o tratamento de sempre.
type ConflictError = Pick<ApiError, 'status' | 'message' | 'code'>

export function isPendingExpensesConflict(error: ConflictError): boolean {
  if (error.status !== 409) return false
  if (error.code) return error.code === API_ERROR_CODES.pendingExpenseDecision
  return /sem decis[aã]o do gestor|aprove ou rejeite cada uma/i.test(error.message)
}

export function isRejectedExpenseConflict(error: ConflictError): boolean {
  if (error.status !== 409) return false
  if (error.code) return error.code === API_ERROR_CODES.rejectedExpenseDecision
  return /despesa rejeitada/i.test(error.message)
}
