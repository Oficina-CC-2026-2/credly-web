// POST /users só recebe e-mail e papel: o nome é informado pela própria pessoa ao aceitar o convite.
export type InviteRole = 'admin' | 'financeiro' | 'user'
export type InvitationInput = { email: string; role: InviteRole }
export type Invitation = InvitationInput & { id: string; status: 'pending' | 'sent' | 'error'; error?: string }
export type InvitationDto = { invitation_id: string; email: string; role: InviteRole; expires_at: string; message: string }

export const inviteRoleLabels: Record<InviteRole, string> = {
  user: 'Colaborador',
  financeiro: 'Financeiro',
  admin: 'Admin',
}
