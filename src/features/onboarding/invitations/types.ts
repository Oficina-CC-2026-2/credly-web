export type InviteRole = 'admin' | 'financeiro' | 'colaborador'
export type InvitationInput = { name: string; email: string; role: InviteRole }
export type Invitation = InvitationInput & { id: string; status: 'pending' | 'sent' | 'error'; error?: string }
export type InvitationDto = { id: string; name: string; email: string; role: InviteRole; status: 'pending' | 'sent' }
