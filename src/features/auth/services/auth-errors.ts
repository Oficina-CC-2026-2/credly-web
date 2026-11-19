export class InvalidCredentialsError extends Error {
  constructor() {
    super('E-mail ou senha inválidos.')
    this.name = 'InvalidCredentialsError'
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
