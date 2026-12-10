import { parseOcrStatus } from './ocr-service'

/**
 * Estado da nota exibido ao colaborador (S5-05).
 *
 * O servidor publica dois campos independentes: `ocr_status` (andamento da
 * leitura da nota) e `status` (decisão sobre a despesa: `registrada`,
 * `validado`, `revisar` ou `revisao_aprovador`). A decisão da despesa tem
 * prioridade porque é ela que libera ou bloqueia a correção manual
 * (`PATCH /expenses/{id}/ocr`).
 *
 * `revisao_aprovador` é a correção feita pelo colaborador (ou a edição de uma despesa já lida
 * pela nota): ela nunca vira `validado` sozinha e fica com o aprovador.
 */
export type ReceiptStatus =
  | 'sem-nota' | 'processando' | 'validado' | 'revisar' | 'revisao-aprovador' | 'falhou' | 'lida'

export function receiptStatus(expense: { status: string; ocrStatus: string | null }): ReceiptStatus {
  if (expense.status === 'revisao_aprovador') return 'revisao-aprovador'
  if (expense.status === 'revisar') return 'revisar'
  if (expense.status === 'validado') return 'validado'
  const ocr = parseOcrStatus(expense.ocrStatus)
  if (ocr === null) return 'sem-nota'
  if (ocr === 'pendente' || ocr === 'processando') return 'processando'
  // O backend define `falhou` e `erro` no enum; a leitura que não terminou tem o mesmo tratamento.
  if (ocr === 'falhou' || ocr === 'erro') return 'falhou'
  // Leitura concluída sem decisão: ocorre quando a nota chega com a viagem já encerrada.
  return 'lida'
}

export function isProcessing(status: ReceiptStatus) {
  return status === 'processando'
}

export const RECEIPT_STATUS_COPY: Record<ReceiptStatus, { label: string; description: string }> = {
  'sem-nota': {
    label: 'Sem nota',
    description: 'Nenhuma nota fiscal foi anexada a esta despesa.',
  },
  processando: {
    label: 'Processando',
    description: 'Estamos lendo a nota fiscal. Isso costuma levar poucos segundos.',
  },
  validado: {
    label: 'Validado',
    description: 'Os dados da nota conferem com a despesa.',
  },
  revisar: {
    label: 'Revisar',
    description: 'Não conseguimos confirmar todos os dados da nota. Confira e corrija antes de enviar a viagem.',
  },
  'revisao-aprovador': {
    label: 'Em análise do aprovador',
    description: 'Você corrigiu os dados desta despesa. Ela fica aguardando a conferência do aprovador e só vale depois que ele decidir.',
  },
  falhou: {
    label: 'Leitura falhou',
    description: 'Não foi possível ler a nota. Os dados digitados por você foram mantidos.',
  },
  lida: {
    label: 'Nota lida',
    description: 'A nota foi lida, mas a viagem já estava encerrada; os dados digitados foram mantidos.',
  },
}
