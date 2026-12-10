import { ApiError, ApiUnavailableError } from '../auth/services/auth-errors'
import { userFacingError } from '../sprint3/error-message'

export const NOT_DOWNLOADED = 'Nada foi baixado.'

// Mensagem de uma exportação de dados pessoais que falhou.
// - 403 na exportação dos próprios dados: a conta (super_admin ou sem empresa) não tem dados de
//   tenant para exportar; o texto da API é técnico demais para isso.
// - 5xx e rede: a API só devolve o arquivo depois de gravar a auditoria; se algo falha, nada sai.
//   Dizer isso evita a dúvida "baixou ou não?".
export function privacyExportError(reason: unknown, scope: 'self' | 'user'): string {
  if (scope === 'self' && reason instanceof ApiError && reason.status === 403) {
    return 'Sua conta não está vinculada a uma empresa, então não há dados de viagens e despesas para exportar.'
  }
  const message = userFacingError(reason)
  const serverSide = reason instanceof ApiUnavailableError || (reason instanceof ApiError && reason.status >= 500)
  if (!serverSide) return message
  const sentence = /[.!?]$/.test(message) ? message : `${message}.`
  return `${sentence} ${NOT_DOWNLOADED} Tente novamente em instantes.`
}
