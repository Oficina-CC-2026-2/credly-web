export class InvalidCredentialsError extends Error {
  constructor() {
    super('E-mail ou senha inválidos.')
    this.name = 'InvalidCredentialsError'
  }
}

export class SessionExpiredError extends Error {
  constructor() {
    super('Sua sessão expirou. Entre novamente para continuar.')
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
