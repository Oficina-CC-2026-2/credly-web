import { ApiClient } from '../../auth/services/api-client'
import {
  importResultFromDto,
  inviteEntryFromDto,
  inviteResultFromDto,
  roleToApi,
  userFromDto,
  type ImportResult,
  type ImportResultDto,
  type InviteEntry,
  type InviteEntryDto,
  type InviteUserInput,
  type ManagedUser,
  type UserDto,
  type UserInviteDto,
  type UserInviteResult,
  type UserUpdate,
} from '../types'

export const ANONYMIZE_REASON_MAX = 500
export const CSV_MAX_BYTES = 2 * 1024 * 1024

export interface UserAdminService {
  listUsers(): Promise<ManagedUser[]>
  inviteUser(input: InviteUserInput): Promise<UserInviteResult>
  updateUser(userId: string, update: UserUpdate): Promise<ManagedUser>
  deactivateUser(userId: string): Promise<void>
  anonymizeUser(userId: string, reason?: string): Promise<ManagedUser>
  importCsv(file: File): Promise<ImportResult>
  listInvites(): Promise<InviteEntry[]>
  resendInvite(inviteId: string): Promise<void>
}

type UserAdminApi = Pick<ApiClient, 'request'>

const userPath = (userId: string) => `/users/${encodeURIComponent(userId)}`

// Sem fallback de demonstração: 403, 409 (usuário ainda ativo/já anonimizado), 413 e 422
// chegam à tela com o `detail` do backend.
export class HttpUserAdminService implements UserAdminService {
  constructor(private readonly api: UserAdminApi = new ApiClient()) {}

  async listUsers() {
    return (await this.api.request<UserDto[]>('/users', { authenticated: true })).map(userFromDto)
  }

  async inviteUser({ email, role }: InviteUserInput) {
    return inviteResultFromDto(await this.api.request<UserInviteDto>('/users', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ email: email.trim().toLowerCase(), role: roleToApi(role) }),
    }))
  }

  async updateUser(userId: string, update: UserUpdate) {
    const body: { name?: string; role?: string } = {}
    if (update.name !== undefined) body.name = update.name.trim()
    if (update.role !== undefined) body.role = roleToApi(update.role)
    // O backend responde 422 a um PATCH vazio; não vale a viagem.
    if (Object.keys(body).length === 0) throw new Error('Informe o nome ou o perfil para atualizar.')
    return userFromDto(await this.api.request<UserDto>(userPath(userId), {
      method: 'PATCH',
      authenticated: true,
      body: JSON.stringify(body),
    }))
  }

  async deactivateUser(userId: string) {
    await this.api.request<void>(`${userPath(userId)}/deactivate`, { method: 'DELETE', authenticated: true })
  }

  async anonymizeUser(userId: string, reason = '') {
    const motivo = reason.trim()
    if (motivo.length > ANONYMIZE_REASON_MAX) {
      throw new Error(`O motivo pode ter no máximo ${ANONYMIZE_REASON_MAX} caracteres.`)
    }
    return userFromDto(await this.api.request<UserDto>(`${userPath(userId)}/anonymize`, {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify(motivo ? { motivo } : {}),
    }))
  }

  async importCsv(file: File) {
    if (file.size > CSV_MAX_BYTES) throw new Error('O arquivo CSV não pode exceder 2 MB.')
    const body = new FormData()
    body.append('file', file, file.name)
    return importResultFromDto(await this.api.request<ImportResultDto>('/users/import', {
      method: 'POST',
      authenticated: true,
      timeoutMs: 60_000,
      body,
    }))
  }

  async listInvites() {
    const response = await this.api.request<InviteEntryDto[] | { items: InviteEntryDto[] }>('/invites', { authenticated: true })
    return (Array.isArray(response) ? response : response.items).map(inviteEntryFromDto)
  }

  async resendInvite(inviteId: string) {
    await this.api.request<void>(`/invites/${encodeURIComponent(inviteId)}/resend`, {
      method: 'POST',
      authenticated: true,
    })
  }
}

export const userAdminService: UserAdminService = new HttpUserAdminService()
