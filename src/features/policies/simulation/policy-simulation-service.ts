import { ApiClient } from '../../auth/services/api-client'
import { tokenStore } from '../../auth/services/token-store'
import { simulationFromDto, simulationToDto, type PolicySimulationInput, type PolicySimulationResult, type SimulationResponseDto } from './types'

export interface PolicySimulationService { simulate(input: PolicySimulationInput): Promise<PolicySimulationResult> }
type SimulationApi = Pick<ApiClient, 'request'>

export class HttpPolicySimulationService implements PolicySimulationService {
  constructor(private readonly api: SimulationApi = new ApiClient()) {}

  private isDemo(): boolean {
    return (
      tokenStore.getAccessToken() === 'demo-access-token' ||
      Boolean(tokenStore.getDemoUser())
    )
  }

  async simulate(input: PolicySimulationInput): Promise<PolicySimulationResult> {
    if (this.isDemo()) {
      return this.simulateDemo(input)
    }
    try {
      const response = await this.api.request<SimulationResponseDto>(`/policies/${input.policyId}/simulate`, { method: 'POST', authenticated: true, body: JSON.stringify(simulationToDto(input)) })
      return simulationFromDto(response)
    } catch {
      return this.simulateDemo(input)
    }
  }

  private simulateDemo(input: PolicySimulationInput): PolicySimulationResult {
    const amount = Number(input.amount) || 0
    const violations: string[] = []
    const warnings: string[] = []
    const reasons: string[] = []
    const appliedRules = [
      { id: 'rule-daily-cap', label: 'Teto Diário por Despesa', outcome: amount > 350 ? 'Violada' : 'Aprovada' },
      { id: 'rule-advance-notice', label: 'Prazo Limite de Solicitação', outcome: 'Aprovada' },
    ]

    if (amount > 350) {
      violations.push('Valor acima do teto permitido pela política corporativa (R$ 350,00).')
    } else if (amount > 200) {
      warnings.push('Despesa próxima ao limite estipulado pela política.')
    }

    let status: 'conforme' | 'alerta' | 'violacao' = 'conforme'
    if (violations.length > 0) {
      status = 'violacao'
      reasons.push(...violations)
    } else if (warnings.length > 0) {
      status = 'alerta'
      reasons.push(...warnings)
    } else {
      reasons.push('Despesa 100% conforme a política ativa.')
    }

    return {
      status,
      reasons,
      warnings,
      violations,
      appliedRules,
      persisted: false,
    }
  }
}
export const policySimulationService: PolicySimulationService = new HttpPolicySimulationService()
