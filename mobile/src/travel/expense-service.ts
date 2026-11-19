import { MobileApiClient, mobileApiClient } from '../auth/api-client'

export type ExpenseCategory = { id: string; name: string; active: boolean }
export type PolicyStatus = 'conforme' | 'alerta' | 'violacao'
export type ExpenseResult = {
  id: string
  policyStatus: PolicyStatus
  policyReasons: string[]
  ocrStatus: string | null
  /** Decisão da despesa no servidor: `registrada`, `validado` ou `revisar`. */
  status: string
}
export type ExpenseInput = {
  tripId: string
  categoryId: string
  amount: string
  expenseDate: string
  objectKey?: string
  /** UUID estável da tentativa de envio: o backend responde 200 repetido em vez de duplicar a despesa. */
  idempotencyKey?: string
}

/** UUID v4 para `idempotency_key` (o Hermes pode não ter `crypto.randomUUID`). */
export function newIdempotencyKey(): string {
  const webCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (typeof webCrypto?.randomUUID === 'function') return webCrypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16)
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16)
  })
}

type ExpenseResponse = {
  id: string
  policy_status: string
  policy_reasons: unknown
  ocr_status?: string | null
  status?: string
}

export interface ExpenseService {
  listCategories(): Promise<ExpenseCategory[]>
  create(input: ExpenseInput): Promise<ExpenseResult>
  update(expenseId: string, input: Pick<ExpenseInput, 'categoryId' | 'amount' | 'expenseDate'>): Promise<ExpenseResult>
  remove(expenseId: string): Promise<void>
}

export class HttpExpenseService implements ExpenseService {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}

  async listCategories() {
    const categories = await this.api.request<ExpenseCategory[]>('/categories', { authenticated: true })
    if (!Array.isArray(categories)) throw new Error('A API retornou categorias em formato inválido.')
    return categories.filter((category) => category.active && category.id && category.name)
  }

  async create(input: ExpenseInput): Promise<ExpenseResult> {
    const response = await this.api.request<ExpenseResponse>(
      `/trips/${encodeURIComponent(input.tripId)}/expenses`,
      {
        method: 'POST',
        authenticated: true,
        body: JSON.stringify({
          category_id: input.categoryId,
          amount: input.amount,
          expense_date: input.expenseDate,
          ...(input.idempotencyKey ? { idempotency_key: input.idempotencyKey } : {}),
          ...(input.objectKey ? { object_key: input.objectKey, has_receipt: true } : { has_receipt: false }),
        }),
      },
    )
    return this.result(response)
  }

  async update(expenseId: string, input: Pick<ExpenseInput, 'categoryId' | 'amount' | 'expenseDate'>) {
    const response = await this.api.request<ExpenseResponse>(`/expenses/${encodeURIComponent(expenseId)}`, {
      method: 'PATCH', authenticated: true,
      body: JSON.stringify({ category_id: input.categoryId, amount: input.amount, expense_date: input.expenseDate }),
    })
    return this.result(response)
  }

  async remove(expenseId: string) {
    await this.api.request<void>(`/expenses/${encodeURIComponent(expenseId)}`, {
      method: 'DELETE', authenticated: true,
    })
  }

  private result(response: ExpenseResponse): ExpenseResult {
    if (
      !response.id ||
      !['conforme', 'alerta', 'violacao'].includes(response.policy_status) ||
      !Array.isArray(response.policy_reasons) ||
      response.policy_reasons.some((reason) => typeof reason !== 'string')
    ) {
      throw new Error('A API retornou um resultado de política inválido.')
    }
    return {
      id: response.id,
      policyStatus: response.policy_status as PolicyStatus,
      policyReasons: response.policy_reasons as string[],
      ocrStatus: response.ocr_status ?? null,
      status: response.status ?? 'registrada',
    }
  }
}

export const expenseService = new HttpExpenseService()
