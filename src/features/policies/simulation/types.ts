export type SimulationStatus = 'conforme' | 'alerta' | 'violacao'
export type PolicySimulationInput = { policyId: string; categoryId: string; amount: string; expenseDate: string; hasReceipt?: boolean; description?: string }
// Veredito de cada regra da categoria, como o backend devolve em applied_rules.
export type RuleOutcome = 'Aprovada' | 'Alerta' | 'Violada'
export type AppliedRule = { id: string; label: string; outcome: RuleOutcome | string }
export type PolicySimulationResult = { status: SimulationStatus; reasons: string[]; warnings: string[]; violations: string[]; appliedRules: AppliedRule[]; persisted: false }
export type SimulationRequestDto = { category_id: string; amount: string; expense_date: string; has_receipt?: boolean; description?: string }
export type SimulationResponseDto = { status: SimulationStatus; reasons: string[]; warnings?: string[]; violations?: string[]; applied_rules?: Array<{ id: string; label: string; outcome: string }> }

// has_receipt só vai no corpo quando a tela informa o campo (o backend assume false).
export function simulationToDto(input: PolicySimulationInput): SimulationRequestDto { return { category_id: input.categoryId, amount: input.amount, expense_date: input.expenseDate, ...(input.hasReceipt === undefined ? {} : { has_receipt: input.hasReceipt }), ...(input.description?.trim() ? { description: input.description.trim() } : {}) } }
export function simulationFromDto(dto: SimulationResponseDto): PolicySimulationResult { return { status: dto.status, reasons: dto.reasons, warnings: dto.warnings ?? [], violations: dto.violations ?? [], appliedRules: dto.applied_rules ?? [], persisted: false } }

// Classe do selo de cada veredito (verdes, amarelos e vermelhos do status-badge).
export function ruleOutcomeBadge(outcome: string): string {
  switch (outcome) {
    case 'Aprovada': return 'status-badge'
    case 'Alerta': return 'status-badge status-badge--alerta'
    case 'Violada': return 'status-badge status-badge--violacao'
    default: return 'status-badge status-badge--pending'
  }
}

// Motivos que não repetem os alertas e as violações já listados à parte (o backend
// copia as regras em alerta/violadas para reasons, warnings e violations).
export function remainingReasons(result: Pick<PolicySimulationResult, 'reasons' | 'warnings' | 'violations'>): string[] {
  return result.reasons.filter((reason) => !result.warnings.includes(reason) && !result.violations.includes(reason))
}
