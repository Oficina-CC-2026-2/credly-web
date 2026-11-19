import { ApiClient } from '../../auth/services/api-client'
import type { Invitation, InvitationDto, InvitationInput } from './types'

export interface InvitationService { invite(input: InvitationInput): Promise<Invitation> }
type InvitationApi = Pick<ApiClient, 'request'>
export class HttpInvitationService implements InvitationService {
  constructor(private readonly api: InvitationApi = new ApiClient()) {}
  async invite(input: InvitationInput) {
    const dto = await this.api.request<InvitationDto>('/users', {
      method: 'POST', authenticated: true,
      body: JSON.stringify({ email: input.email, role: input.role }),
    })
    return { email: input.email, role: input.role, id: dto.invitation_id, status: 'sent' as const }
  }
}
export const invitationService: InvitationService = new HttpInvitationService()
