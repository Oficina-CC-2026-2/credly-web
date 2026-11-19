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

export class ApiUnavailableError extends Error {
  constructor() {
    super('Não foi possível conectar ao Credly. Verifique sua conexão e tente novamente.')
    this.name = 'ApiUnavailableError'
  }
}

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

/**
 * Resposta que a API deu com sucesso, mas que o app recusa (perfil, escopo ou permissões
 * inválidos). Não é falha de rede: tentar de novo não resolve, então a sessão é descartada.
 */
export class InvalidSessionError extends ApiError {
  constructor(message: string) {
    super(message, 502)
    this.name = 'InvalidSessionError'
  }
}

// Só uma rejeição definitiva do refresh token (400, 401 ou 403) prova que a sessão acabou.
export function isRefreshRejection(error: unknown): boolean {
  return error instanceof InvalidCredentialsError
    || (error instanceof ApiError && [400, 401, 403].includes(error.status))
}

// Rede, timeout, 5xx e 429 falham no caminho até o servidor; os tokens seguem válidos.
export function isTransientError(error: unknown): boolean {
  if (error instanceof InvalidSessionError) return false
  return error instanceof ApiUnavailableError
    || (error instanceof ApiError && (error.status >= 500 || error.status === 429))
}
