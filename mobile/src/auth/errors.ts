export class InvalidCredentialsError extends Error {
  constructor(message = 'E-mail ou senha inválidos.') {
    super(message)
    this.name = 'InvalidCredentialsError'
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
