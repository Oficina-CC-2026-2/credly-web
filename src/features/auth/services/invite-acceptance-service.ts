import { ApiClient } from './api-client'
import { ApiError } from './auth-errors'

// POST /invites/accept (público): o token vem do link do e-mail de convite.
export const INVITE_TOKEN_MIN = 32
export const INVITE_TOKEN_MAX = 256
export const INVITE_PASSWORD_MIN = 8

export type AcceptInviteInput = { token: string; name?: string; password: string }
export type AcceptedInvitation = {
  userId: string
  tenantId: string
  email: string
  role: string
  message: string
}
type AcceptedInvitationDto = {
  user_id: string
  tenant_id: string
  email: string
  role: string
  message: string
}

export interface InviteAcceptanceService {
  accept(input: AcceptInviteInput): Promise<AcceptedInvitation>
}

export function isPlausibleInviteToken(token: string) {
  return token.length >= INVITE_TOKEN_MIN && token.length <= INVITE_TOKEN_MAX
}

export class HttpInviteAcceptanceService implements InviteAcceptanceService {
  constructor(private readonly api: Pick<ApiClient, 'request'> = new ApiClient()) {}

  async accept({ token, name, password }: AcceptInviteInput) {
    const trimmedName = name?.trim()
    const dto = await this.api.request<AcceptedInvitationDto>('/invites/accept', {
      method: 'POST',
      retryAfterRefresh: false,
      body: JSON.stringify({ token, password, ...(trimmedName ? { name: trimmedName } : {}) }),
    })
    return {
      userId: dto.user_id,
      tenantId: dto.tenant_id,
      email: dto.email,
      role: dto.role,
      message: dto.message,
    }
  }
}

export const inviteAcceptanceService: InviteAcceptanceService = new HttpInviteAcceptanceService()

// 404 convite inválido, 409 já usado/substituído, 410 expirado: o `detail` do backend
// descreve o caso, mas aqui trocamos por uma orientação do que a pessoa deve fazer.
export function inviteErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404) return 'Este convite não é válido. Confira o link recebido por e-mail.'
    if (error.status === 409) return 'Este convite já foi usado ou foi substituído por um mais recente. Procure o e-mail do convite mais novo ou entre com sua senha.'
    if (error.status === 410) return 'Este convite expirou. Peça ao administrador para reenviar o convite.'
    return error.message
  }
  return error instanceof Error ? error.message : 'Não foi possível ativar a conta agora. Tente novamente.'
}
