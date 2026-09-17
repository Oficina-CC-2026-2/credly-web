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

export class UnsupportedOperationError extends Error {
  constructor() {
    super('A API atual ainda não oferece recuperação de senha. Fale com o administrador da sua empresa.')
    this.name = 'UnsupportedOperationError'
  }
}
