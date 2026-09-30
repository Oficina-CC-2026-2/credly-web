import { ApiError, ApiUnavailableError, InvalidCredentialsError } from '../auth/services/auth-errors'

export function userFacingError(error: unknown): string {
  if (
    error instanceof ApiError ||
    error instanceof ApiUnavailableError ||
    error instanceof InvalidCredentialsError
  ) {
    return error.message
  }
  return 'Não foi possível concluir a solicitação. Tente novamente.'
}
