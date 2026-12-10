import { formatWait } from '../../../lib/wait'

export class InvalidCredentialsError extends Error {
  constructor(message = 'E-mail ou senha inválidos.') {
    super(message)
    this.name = 'InvalidCredentialsError'
  }
}

// Sessão já aberta que o servidor deixou de aceitar (refresh recusado, ou 401 mesmo depois de
// renovar o token). Estende InvalidCredentialsError para que as telas que já tratam essa classe
// como "sessão expirada" continuem funcionando; só o login mostra "E-mail ou senha inválidos."
export const SESSION_EXPIRED_MESSAGE = 'Sua sessão expirou. Entre novamente para continuar.'

export class SessionExpiredError extends InvalidCredentialsError {
  constructor() {
    super(SESSION_EXPIRED_MESSAGE)
    this.name = 'SessionExpiredError'
  }
}

// Códigos estáveis de erro de negócio (campo `code` do corpo e cabeçalho `X-Error-Code`). O texto do
// `detail` é para ler e pode mudar; quem decide o que fazer deve olhar o código. Servidor antigo não
// envia código: nesse caso o painel cai no texto do `detail` (ver `isPendingExpensesConflict`).
export const API_ERROR_CODES = {
  duplicateReceipt: 'comprovante_duplicado',
  receiptAlreadyLinked: 'comprovante_ja_vinculado',
  invalidFileContent: 'arquivo_conteudo_invalido',
  fileNotFound: 'arquivo_nao_encontrado',
  futureDate: 'data_futura',
  dateBeforeTripStart: 'data_anterior_ao_inicio_da_viagem',
  expensesProcessing: 'envio_despesas_em_processamento',
  pendingExpenseDecision: 'decisao_despesa_pendente',
  rejectedExpenseDecision: 'decisao_despesa_rejeitada',
  loginBlocked: 'login_bloqueado',
} as const

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryAfter?: number,
    // Código estável do erro de negócio, quando o servidor envia (`API_ERROR_CODES`).
    public readonly code?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

// Login recusado por excesso de tentativas (429): por IP ou por conta. `retryAfter` vem do
// cabeçalho Retry-After, em segundos, e é a espera real do servidor (cresce a cada nova falha).
export function loginBlockedMessage(retryAfter?: number): string {
  const wait = retryAfter ? `Aguarde ${formatWait(retryAfter)}` : 'Aguarde alguns minutos'
  return `Acesso bloqueado temporariamente por excesso de tentativas. ${wait} e tente de novo. Se esqueceu a senha, use "Esqueci minha senha".`
}

export class ApiUnavailableError extends Error {
  constructor() {
    super('Não foi possível conectar ao Credly. Verifique sua conexão e tente novamente.')
    this.name = 'ApiUnavailableError'
  }
}

// Só uma rejeição definitiva do refresh token (400, 401 ou 403) prova que a sessão acabou.
export function isRefreshRejection(error: unknown): boolean {
  return error instanceof InvalidCredentialsError
    || (error instanceof ApiError && [400, 401, 403].includes(error.status))
}

// Rede, timeout, 5xx e 429 falham no caminho até o servidor; o refresh token segue válido.
export function isTransientAuthError(error: unknown): boolean {
  return error instanceof ApiUnavailableError
    || (error instanceof ApiError && (error.status >= 500 || error.status === 429))
}
