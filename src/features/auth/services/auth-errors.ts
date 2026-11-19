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

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryAfter?: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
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
