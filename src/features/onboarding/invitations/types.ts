export type InviteRole = 'admin' | 'user'
export type InvitationInput = { name: string; email: string; role: InviteRole }
export type Invitation = InvitationInput & { id: string; status: 'pending' | 'sent' | 'error'; error?: string }
export type InvitationDto = { invitation_id: string; email: string; role: InviteRole; expires_at: string; message: string }
