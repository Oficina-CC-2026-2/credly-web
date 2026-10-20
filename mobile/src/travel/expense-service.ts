import { MobileApiClient, mobileApiClient } from '../auth/api-client'
import { ApiError, ApiUnavailableError } from '../auth/errors'
import type { components } from '../api/generated'

export type ExpenseCategory = components['schemas']['CategoryOut']
export type PolicyStatus = NonNullable<components['schemas']['ExpenseResponse']['policy_status']>
export type ExpenseResult = { id: string; policyStatus: PolicyStatus; policyReasons: string[]; ocrStatus: string | null }
export type ExpenseInput = { tripId: string; categoryId: string; amount: string; expenseDate: string; objectKey?: string }

export class ExpenseSubmissionUncertainError extends Error {
  constructor() {
    super('O envio ficou sem confirmação. A despesa pode ter sido registrada. Confira com o responsável antes de lançar novamente; seus dados continuam nesta tela.')
    this.name = 'ExpenseSubmissionUncertainError'
  }
}
export interface ExpenseService {
  listCategories(): Promise<ExpenseCategory[]>
  create(input: ExpenseInput): Promise<ExpenseResult>
}
export class HttpExpenseService implements ExpenseService {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}
  async listCategories() {
    const categories = await this.api.request<ExpenseCategory[]>('/categories', { authenticated: true })
    if (!Array.isArray(categories) || categories.some((category) => !category || !category.id || !category.name || typeof category.active !== 'boolean')) {
      throw new Error('A API retornou categorias em formato inválido.')
    }
    return categories.filter((category) => category.active)
  }
  async create(input: ExpenseInput): Promise<ExpenseResult> {
    const body: components['schemas']['ExpenseCreate'] = {
      category_id: input.categoryId, amount: input.amount, expense_date: input.expenseDate,
      ...(input.objectKey ? { object_key: input.objectKey, has_receipt: true } : { has_receipt: false }),
    }
    let response: components['schemas']['ExpenseResponse']
    try {
      response = await this.api.request<components['schemas']['ExpenseResponse']>(
        `/trips/${encodeURIComponent(input.tripId)}/expenses`,
        { method: 'POST', authenticated: true, body: JSON.stringify(body) },
      )
    } catch (error) {
      // Sem idempotência no servidor, retry de um POST sem resposta pode duplicar despesa.
      if (error instanceof ApiUnavailableError || (error instanceof ApiError && error.status >= 500)) {
        throw new ExpenseSubmissionUncertainError()
      }
      throw error
    }
    if (!response?.id || !response.policy_status || !['conforme', 'alerta', 'violacao'].includes(response.policy_status) ||
        !Array.isArray(response.policy_reasons) || response.policy_reasons.some((reason) => typeof reason !== 'string')) {
      throw new ExpenseSubmissionUncertainError()
    }
    return { id: response.id, policyStatus: response.policy_status, policyReasons: response.policy_reasons, ocrStatus: response.ocr_status ?? null }
  }
}
export const expenseService = new HttpExpenseService()
