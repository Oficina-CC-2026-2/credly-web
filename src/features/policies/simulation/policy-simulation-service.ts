import { ApiClient } from '../../auth/services/api-client'
import { simulationFromDto, simulationToDto, type PolicySimulationInput, type PolicySimulationResult, type SimulationResponseDto } from './types'

export interface PolicySimulationService { simulate(input: PolicySimulationInput): Promise<PolicySimulationResult> }
type SimulationApi = Pick<ApiClient, 'request'>
export class HttpPolicySimulationService implements PolicySimulationService {
  constructor(private readonly api: SimulationApi = new ApiClient()) {}
  async simulate(input: PolicySimulationInput) { const response = await this.api.request<SimulationResponseDto>(`/policies/${input.policyId}/simulate`, { method: 'POST', authenticated: true, body: JSON.stringify(simulationToDto(input)) }); return simulationFromDto(response) }
}
export const policySimulationService: PolicySimulationService = new HttpPolicySimulationService()
