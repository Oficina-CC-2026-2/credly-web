import { ApiClient } from './api-client'
import { ApiError } from './auth-errors'

// Recuperação de senha por link: o e-mail traz /redefinir-senha?token=...
// POST /auth/password/forgot {email} -> 202 (sempre, não revela se o e-mail existe)
// POST /auth/password/reset {token, new_password} -> 204; 400 token inválido/expirado; 422 senha fraca
export const RESET_PASSWORD_MIN = 8

export interface PasswordRecoveryService {
  requestReset(email: string): Promise<void>
  resetPassword(token: string, newPassword: string): Promise<void>
}

export class HttpPasswordRecoveryService implements PasswordRecoveryService {
  constructor(private readonly api: Pick<ApiClient, 'request'> = new ApiClient()) {}

  async requestReset(email: string) {
    await this.api.request<void>('/auth/password/forgot', {
      method: 'POST',
      retryAfterRefresh: false,
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    })
  }

  async resetPassword(token: string, newPassword: string) {
    await this.api.request<void>('/auth/password/reset', {
      method: 'POST',
      retryAfterRefresh: false,
      body: JSON.stringify({ token, new_password: newPassword }),
    })
  }
}

export const passwordRecoveryService: PasswordRecoveryService = new HttpPasswordRecoveryService()

export function requestResetErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 429) return error.message
  return error instanceof Error
    ? error.message
    : 'Não foi possível solicitar a recuperação agora. Tente novamente.'
}

export function resetPasswordErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 400) {
    return 'O link de redefinição é inválido ou expirou. Solicite um novo link.'
  }
  return error instanceof Error
    ? error.message
    : 'Não foi possível redefinir a senha agora. Tente novamente.'
}

// 400 do /reset indica token inválido, expirado ou já usado: só um novo pedido resolve.
export function isInvalidResetTokenError(error: unknown) {
  return error instanceof ApiError && error.status === 400
}
