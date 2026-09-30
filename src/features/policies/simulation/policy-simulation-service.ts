import { ApiClient } from '../../auth/services/api-client'
import { assertDemoSuccess, demoDelay, isSprint3Demo } from '../../sprint3/service-mode'
import { simulationFromDto, simulationToDto, type PolicySimulationInput, type PolicySimulationResult, type SimulationResponseDto } from './types'

export interface PolicySimulationService { simulate(input: PolicySimulationInput): Promise<PolicySimulationResult> }
type SimulationApi = Pick<ApiClient, 'request'>
export class HttpPolicySimulationService implements PolicySimulationService {
  constructor(private readonly api: SimulationApi = new ApiClient()) {}
  async simulate(input: PolicySimulationInput) { const response = await this.api.request<SimulationResponseDto>(`/policies/${input.policyId}/simulate`, { method: 'POST', authenticated: true, body: JSON.stringify(simulationToDto(input)) }); return simulationFromDto(response) }
}
export class MockPolicySimulationService implements PolicySimulationService {
  async simulate(input: PolicySimulationInput): Promise<PolicySimulationResult> {
    await demoDelay(420); assertDemoSuccess()
    const amount = Number(input.amount)
    if (amount > 500) return { status: 'violacao', reasons: ['Valor acima do teto demonstrativo da política.'], warnings: [], violations: ['Reduza o valor ou solicite aprovação excepcional.'], appliedRules: [{ id: 'demo-limit', label: 'Teto por despesa', outcome: 'Limite demonstrativo de R$ 500,00 excedido' }], persisted: false }
    if (amount > 120) return { status: 'alerta', reasons: ['Valor requer atenção antes da publicação da despesa.'], warnings: ['Pode ser necessário apresentar comprovante ou aprovação.'], violations: [], appliedRules: [{ id: 'demo-warning', label: 'Limite por despesa', outcome: 'Acima de R$ 120,00' }], persisted: false }
    return { status: 'conforme', reasons: ['A despesa hipotética atende às regras demonstrativas.'], warnings: [], violations: [], appliedRules: [{ id: 'demo-ok', label: 'Limite por despesa', outcome: 'Dentro do limite de R$ 120,00' }], persisted: false }
  }
}
export const policySimulationService: PolicySimulationService = isSprint3Demo ? new MockPolicySimulationService() : new HttpPolicySimulationService()
