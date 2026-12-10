import { randomUUID } from 'expo-crypto'
import { enumValues, type ApiCategory, type ApiExpense, type ApiExpenseCreate, type ApiExpenseUpdate } from '../api/contract'
import { MobileApiClient, mobileApiClient } from '../auth/api-client'
import { classifyExpenseError } from '../auth/errors'

export type ExpenseCategory = ApiCategory
export type PolicyStatus = NonNullable<ApiExpense['policy_status']>

const POLICY_STATUSES = enumValues<PolicyStatus>({ conforme: true, alerta: true, violacao: true })

export function isPolicyStatus(value: unknown): value is PolicyStatus {
  return POLICY_STATUSES.includes(value as PolicyStatus)
}

export type ExpenseResult = {
  id: string
  policyStatus: PolicyStatus
  policyReasons: string[]
  ocrStatus: NonNullable<ApiExpense['ocr_status']> | null
  /** Decisão da despesa no servidor: `registrada`, `validado`, `revisar` ou `revisao_aprovador` (correção do colaborador aguardando o aprovador). */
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

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * UUID v4 para `idempotency_key`. A chave decide se o servidor repete uma despesa já gravada,
 * então prefere uma fonte criptográfica: `crypto.randomUUID` (web), depois o módulo nativo do
 * Expo; `Math.random` só entra se nenhuma das duas existir (o Hermes pode não ter a primeira).
 */
export function newIdempotencyKey(): string {
  const webCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (typeof webCrypto?.randomUUID === 'function') return webCrypto.randomUUID()
  try {
    const native = randomUUID()
    if (typeof native === 'string' && UUID_V4.test(native)) return native
  } catch {
    // Módulo nativo indisponível (testes, ambiente sem o Expo Crypto): cai no fallback.
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16)
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16)
  })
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
    const categories = await this.api.request<ApiCategory[]>('/categories', { authenticated: true })
    if (!Array.isArray(categories)) throw new Error('A API retornou categorias em formato inválido.')
    return categories.filter((category) => category.active && category.id && category.name)
  }

  async create(input: ExpenseInput): Promise<ExpenseResult> {
    // `amount` segue como string decimal: o backend aceita número ou texto e devolve texto.
    const body: ApiExpenseCreate = {
      category_id: input.categoryId,
      amount: input.amount,
      expense_date: input.expenseDate,
      ...(input.idempotencyKey ? { idempotency_key: input.idempotencyKey } : {}),
      ...(input.objectKey ? { object_key: input.objectKey, has_receipt: true } : { has_receipt: false }),
    }
    try {
      const response = await this.api.request<ApiExpense>(
        `/trips/${encodeURIComponent(input.tripId)}/expenses`,
        { method: 'POST', authenticated: true, body: JSON.stringify(body) },
      )
      return this.result(response)
    } catch (error) {
      throw classifyExpenseError(error)
    }
  }

  async update(expenseId: string, input: Pick<ExpenseInput, 'categoryId' | 'amount' | 'expenseDate'>) {
    const body: ApiExpenseUpdate = { category_id: input.categoryId, amount: input.amount, expense_date: input.expenseDate }
    try {
      const response = await this.api.request<ApiExpense>(`/expenses/${encodeURIComponent(expenseId)}`, {
        method: 'PATCH', authenticated: true, body: JSON.stringify(body),
      })
      return this.result(response)
    } catch (error) {
      throw classifyExpenseError(error)
    }
  }

  async remove(expenseId: string) {
    await this.api.request<void>(`/expenses/${encodeURIComponent(expenseId)}`, {
      method: 'DELETE', authenticated: true,
    })
  }

  private result(response: ApiExpense): ExpenseResult {
    // POST/PATCH de despesa avaliam a política no ato (`_evaluate_policy` nunca devolve nulo);
    // o `null` do contrato aparece em outras respostas, como a correção via OCR.
    if (
      !response.id ||
      !isPolicyStatus(response.policy_status) ||
      !Array.isArray(response.policy_reasons) ||
      response.policy_reasons.some((reason) => typeof reason !== 'string')
    ) {
      throw new Error('A API retornou um resultado de política inválido.')
    }
    return {
      id: response.id,
      policyStatus: response.policy_status,
      policyReasons: response.policy_reasons,
      ocrStatus: response.ocr_status ?? null,
      status: response.status ?? 'registrada',
    }
  }
}

export const expenseService = new HttpExpenseService()
