import { ApiClient } from '../../auth/services/api-client'
import { assertDemoSuccess, demoDelay, isSprint3Demo } from '../../sprint3/service-mode'
import type { Invitation, InvitationDto, InvitationInput } from './types'

export interface InvitationService { invite(input: InvitationInput): Promise<Invitation> }
type InvitationApi = Pick<ApiClient, 'request'>
export class HttpInvitationService implements InvitationService {
  constructor(private readonly api: InvitationApi = new ApiClient()) {}
  async invite(input: InvitationInput) { const dto = await this.api.request<InvitationDto>('/users/invitations', { method: 'POST', authenticated: true, body: JSON.stringify(input) }); return { ...dto } }
}
export class MockInvitationService implements InvitationService {
  async invite(input: InvitationInput): Promise<Invitation> { await demoDelay(); assertDemoSuccess(); return { ...input, id: crypto.randomUUID(), status: 'sent' } }
}
export const invitationService: InvitationService = isSprint3Demo ? new MockInvitationService() : new HttpInvitationService()
