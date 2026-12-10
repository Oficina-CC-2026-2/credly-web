/**
 * Marca estável de cada erro do app. O app decide o que fazer (enfileirar offline, derrubar a
 * sessão, pedir outra foto) pelo `code`, nunca por `instanceof` entre módulos: o mesmo arquivo
 * pode ser avaliado duas vezes (bundle web com duas rotas para o mesmo módulo, Metro com
 * symlinks, `jest.isolateModules`), e cada avaliação cria uma classe nova, para a qual o
 * `instanceof` da outra devolve `false` em silêncio. O texto `credly.` evita choque com os
 * `code` de outras bibliotecas (`ECONNRESET` etc.).
 */
export const ERROR_CODE = {
  invalidCredentials: 'credly.invalid-credentials',
  sessionExpired: 'credly.session-expired',
  apiUnavailable: 'credly.api-unavailable',
  api: 'credly.api-error',
  invalidReceipt: 'credly.invalid-receipt',
  duplicateReceipt: 'credly.duplicate-receipt',
  futureExpenseDate: 'credly.future-expense-date',
  invalidSession: 'credly.invalid-session',
} as const

export type ErrorCode = typeof ERROR_CODE[keyof typeof ERROR_CODE]

/** Códigos da família `ApiError`: respostas HTTP recusadas, com `status`. */
type ApiErrorCode =
  | typeof ERROR_CODE.api
  | typeof ERROR_CODE.invalidReceipt
  | typeof ERROR_CODE.duplicateReceipt
  | typeof ERROR_CODE.futureExpenseDate
  | typeof ERROR_CODE.invalidSession

const API_ERROR_CODES: readonly string[] = [
  ERROR_CODE.api,
  ERROR_CODE.invalidReceipt,
  ERROR_CODE.duplicateReceipt,
  ERROR_CODE.futureExpenseDate,
  ERROR_CODE.invalidSession,
]

function codeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const { code } = error as { code?: unknown }
  return typeof code === 'string' ? code : undefined
}

export class InvalidCredentialsError extends Error {
  readonly code = ERROR_CODE.invalidCredentials

  constructor() {
    super('E-mail ou senha inválidos.')
    this.name = 'InvalidCredentialsError'
  }
}

export class SessionExpiredError extends Error {
  readonly code = ERROR_CODE.sessionExpired

  constructor() {
    super('Sua sessão expirou. Entre novamente para continuar.')
    this.name = 'SessionExpiredError'
  }
}

export class ApiUnavailableError extends Error {
  readonly code = ERROR_CODE.apiUnavailable

  constructor(message = 'Não foi possível conectar ao Credly. Verifique sua conexão e tente novamente.') {
    super(message)
    this.name = 'ApiUnavailableError'
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    // Só as subclasses abaixo passam o terceiro argumento.
    public readonly code: ApiErrorCode = ERROR_CODE.api,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/**
 * O servidor leu o arquivo enviado e recusou o conteúdo (422 em `/uploads/receipts/confirm`:
 * não é JPEG, PNG nem PDF, ou não bate com o tipo declarado) e já o apagou do armazenamento.
 * É erro de validação da foto, não falha de envio: reenviar o mesmo arquivo não resolve, então
 * a pessoa precisa de outra foto. Não é transitório.
 */
export class InvalidReceiptError extends ApiError {
  constructor(detail?: string) {
    super(
      `A nota foi recusada${detail ? ` pelo servidor (${detail})` : ''}. Tire ou escolha outra foto.`,
      422,
      ERROR_CODE.invalidReceipt,
    )
    this.name = 'InvalidReceiptError'
  }
}

/**
 * 409 "Comprovante duplicado": o arquivo da nota já foi usado em outra despesa da empresa
 * (`POST /trips/{id}/expenses` e troca de nota). Reenviar o mesmo arquivo repete o 409, então,
 * como a foto recusada, só outra foto (ou seguir sem nota) resolve. Não é transitório.
 */
export class DuplicateReceiptError extends ApiError {
  constructor() {
    super('Esta nota fiscal já foi usada em outra despesa da empresa.', 409, ERROR_CODE.duplicateReceipt)
    this.name = 'DuplicateReceiptError'
  }
}

/**
 * 422 "Data da despesa não pode estar no futuro". O servidor compara com o dia de Brasília, então
 * pode recusar uma data que o aparelho (em outro fuso) ainda considera de hoje.
 */
export class FutureExpenseDateError extends ApiError {
  constructor() {
    super('A data da despesa não pode estar no futuro (o servidor usa o dia de Brasília). Corrija a data.', 422, ERROR_CODE.futureExpenseDate)
    this.name = 'FutureExpenseDateError'
  }
}

/**
 * Dá tipo às recusas de despesa que a API só descreve em `detail`. Qualquer outro erro passa
 * intacto, inclusive as subclasses de `ApiError` já tipadas.
 */
export function classifyExpenseError(error: unknown): unknown {
  if (!isApiError(error) || error.code !== ERROR_CODE.api) return error
  const detail = error.message.toLowerCase()
  if (error.status === 409 && detail.includes('comprovante duplicado')) return new DuplicateReceiptError()
  if (error.status === 422 && /data da despesa n[aã]o pode estar no futuro/.test(detail)) return new FutureExpenseDateError()
  return error
}

/**
 * Resposta que a API deu com sucesso, mas que o app recusa (perfil, escopo ou permissões
 * inválidos). Não é falha de rede: tentar de novo não resolve, então a sessão é descartada.
 */
export class InvalidSessionError extends ApiError {
  constructor(message: string) {
    super(message, 502, ERROR_CODE.invalidSession)
    this.name = 'InvalidSessionError'
  }
}

export const isInvalidCredentialsError = (error: unknown): error is InvalidCredentialsError =>
  codeOf(error) === ERROR_CODE.invalidCredentials

export const isSessionExpiredError = (error: unknown): error is SessionExpiredError =>
  codeOf(error) === ERROR_CODE.sessionExpired

export const isApiUnavailableError = (error: unknown): error is ApiUnavailableError =>
  codeOf(error) === ERROR_CODE.apiUnavailable

/** `ApiError` e subclasses (foto recusada, nota duplicada, data futura, sessão inválida). */
export function isApiError(error: unknown): error is ApiError {
  const code = codeOf(error)
  return code !== undefined
    && API_ERROR_CODES.includes(code)
    && typeof (error as { status?: unknown }).status === 'number'
}

export const isInvalidReceiptError = (error: unknown): error is InvalidReceiptError =>
  codeOf(error) === ERROR_CODE.invalidReceipt

export const isDuplicateReceiptError = (error: unknown): error is DuplicateReceiptError =>
  codeOf(error) === ERROR_CODE.duplicateReceipt

export const isFutureExpenseDateError = (error: unknown): error is FutureExpenseDateError =>
  codeOf(error) === ERROR_CODE.futureExpenseDate

export const isInvalidSessionError = (error: unknown): error is InvalidSessionError =>
  codeOf(error) === ERROR_CODE.invalidSession

// Só uma rejeição definitiva do refresh token (400, 401 ou 403) prova que a sessão acabou.
export function isRefreshRejection(error: unknown): boolean {
  return isInvalidCredentialsError(error)
    || (isApiError(error) && [400, 401, 403].includes(error.status))
}

// Rede, timeout, 5xx e 429 falham no caminho até o servidor; os tokens seguem válidos.
export function isTransientError(error: unknown): boolean {
  if (isInvalidSessionError(error)) return false
  return isApiUnavailableError(error)
    || (isApiError(error) && (error.status >= 500 || error.status === 429))
}
