// Administração de usuários do tenant (admin): GET/POST /users, PATCH /users/{id},
// DELETE /users/{id}/deactivate, POST /users/{id}/anonymize, POST /users/import,
// GET /invites e POST /invites/{id}/resend.

// Papéis como a tela os mostra. A API recebe `user` para colaborador.
export type ManagedRole = 'admin' | 'financeiro' | 'colaborador'
export type ApiManagedRole = 'admin' | 'financeiro' | 'user'

export const managedRoles: readonly ManagedRole[] = ['colaborador', 'financeiro', 'admin']

export const managedRoleLabels: Record<ManagedRole, string> = {
  admin: 'Admin',
  financeiro: 'Financeiro',
  colaborador: 'Colaborador',
}

export function roleToApi(role: ManagedRole): ApiManagedRole {
  return role === 'colaborador' ? 'user' : role
}

// O backend devolve o papel real (admin|financeiro|colaborador); versões antigas devolviam `user`.
export function roleFromApi(role: string): ManagedRole {
  if (role === 'admin') return 'admin'
  if (role === 'financeiro') return 'financeiro'
  return 'colaborador'
}

export type UserDto = {
  id: string
  name: string
  email: string
  tenant_id: string
  role: string
  is_active: boolean
}

export type ManagedUser = {
  id: string
  name: string
  email: string
  role: ManagedRole
  active: boolean
}

export type UserUpdate = { name?: string; role?: ManagedRole }

export type InviteUserInput = { email: string; role: ManagedRole }
export type UserInviteDto = {
  invitation_id: string
  email: string
  role: string
  expires_at: string
  message: string
}
export type UserInviteResult = { invitationId: string; email: string; role: ManagedRole; expiresAt: string }

export type ImportAcceptedRow = { line: number; name: string; email: string; role: ManagedRole }
export type ImportRejectedRow = { line: number; name: string; email: string; role: string; reasons: string[] }
export type ImportResult = {
  totalRows: number
  acceptedCount: number
  rejectedCount: number
  accepted: ImportAcceptedRow[]
  rejected: ImportRejectedRow[]
}
export type ImportResultDto = {
  total_rows: number
  accepted_count: number
  rejected_count: number
  accepted: { line: number; name: string; email: string; role: string }[]
  rejected: { line: number; name: string; email: string; role: string; reasons: string[] }[]
}

export type InviteStatus = 'pending' | 'accepted' | 'expired'
export type InviteEntryDto = {
  id: string
  email: string
  role: string
  status: InviteStatus
  created_at: string
  expires_at: string
}
export type InviteEntry = {
  id: string
  email: string
  role: ManagedRole
  status: InviteStatus
  createdAt: string
  expiresAt: string
}

export const inviteStatusLabels: Record<InviteStatus, string> = {
  pending: 'Pendente',
  accepted: 'Aceito',
  expired: 'Expirado',
}

export function userFromDto(dto: UserDto): ManagedUser {
  return { id: dto.id, name: dto.name, email: dto.email, role: roleFromApi(dto.role), active: dto.is_active }
}

export function inviteResultFromDto(dto: UserInviteDto): UserInviteResult {
  return { invitationId: dto.invitation_id, email: dto.email, role: roleFromApi(dto.role), expiresAt: dto.expires_at }
}

export function importResultFromDto(dto: ImportResultDto): ImportResult {
  return {
    totalRows: dto.total_rows,
    acceptedCount: dto.accepted_count,
    rejectedCount: dto.rejected_count,
    accepted: dto.accepted.map((row) => ({ line: row.line, name: row.name, email: row.email, role: roleFromApi(row.role) })),
    rejected: dto.rejected.map((row) => ({ ...row })),
  }
}

export function inviteEntryFromDto(dto: InviteEntryDto): InviteEntry {
  return {
    id: dto.id,
    email: dto.email,
    role: roleFromApi(dto.role),
    status: dto.status,
    createdAt: dto.created_at,
    expiresAt: dto.expires_at,
  }
}
