export type SimulationStatus = 'conforme' | 'alerta' | 'violacao'
export type PolicySimulationInput = { policyId: string; categoryId: string; amount: string; expenseDate: string; description?: string }
export type AppliedRule = { id: string; label: string; outcome: string }
export type PolicySimulationResult = { status: SimulationStatus; reasons: string[]; warnings: string[]; violations: string[]; appliedRules: AppliedRule[]; persisted: false }
export type SimulationRequestDto = { category_id: string; amount: string; expense_date: string; description?: string }
export type SimulationResponseDto = { status: SimulationStatus; reasons: string[]; warnings?: string[]; violations?: string[]; applied_rules?: Array<{ id: string; label: string; outcome: string }> }

export function simulationToDto(input: PolicySimulationInput): SimulationRequestDto { return { category_id: input.categoryId, amount: input.amount, expense_date: input.expenseDate, ...(input.description?.trim() ? { description: input.description.trim() } : {}) } }
export function simulationFromDto(dto: SimulationResponseDto): PolicySimulationResult { return { status: dto.status, reasons: dto.reasons, warnings: dto.warnings ?? [], violations: dto.violations ?? [], appliedRules: dto.applied_rules ?? [], persisted: false } }
