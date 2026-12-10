import {
  enumValues, type ApiExpenseOcr, type ApiOcrCorrected, type ApiOcrCorrection, type ApiOcrExtraction, type ApiOcrStatus,
} from '../api/contract'
import { MobileApiClient, mobileApiClient } from '../auth/api-client'
import { classifyExpenseError } from '../auth/errors'
import { isPolicyStatus, type PolicyStatus } from './expense-service'

/** Estados da nota publicados pelo servidor (ReceiptOcrStatus): `receipt.ocr_status`. */
export type OcrStatus = ApiOcrStatus

/** Sugestões normalizadas do OCR; campos não lidos chegam nulos. */
export type OcrExtraction = {
  amount: string | null
  categoryId: string | null
  expenseDate: string | null
  confidence: number | null
}

/** Resposta de `GET /expenses/{id}/ocr`: dados persistidos + sugestões. */
export type ExpenseOcr = {
  expenseId: string
  amount: string
  categoryId: string
  expenseDate: string
  status: string
  ocrStatus: OcrStatus | null
  extraction: OcrExtraction | null
}

export type OcrCorrectionInput = {
  amount: string
  categoryId: string
  expenseDate: string
}

/** Despesa devolvida por `PATCH /expenses/{id}/ocr` (S5-04). */
export type CorrectedExpense = {
  id: string
  amount: string
  categoryId: string
  expenseDate: string
  status: string
  policyStatus: PolicyStatus | null
  policyReasons: string[]
}

// Exaustivo: um novo valor de `ReceiptOcrStatus` no backend quebra o typecheck até ser tratado aqui.
const OCR_STATUSES = enumValues<OcrStatus>({ pendente: true, processando: true, concluido: true, falhou: true, erro: true })

export function parseOcrStatus(value: unknown): OcrStatus | null {
  return OCR_STATUSES.includes(value as OcrStatus) ? value as OcrStatus : null
}

function parseConfidence(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : null
}

function parseExtraction(value: ApiOcrExtraction | null | undefined): OcrExtraction | null {
  if (!value || typeof value !== 'object') return null
  return {
    amount: value.amount === null || value.amount === undefined ? null : String(value.amount),
    categoryId: value.category_id ?? null,
    expenseDate: value.expense_date ?? null,
    confidence: parseConfidence(value.confidence),
  }
}

export interface OcrService {
  get(expenseId: string): Promise<ExpenseOcr>
  correct(expenseId: string, input: OcrCorrectionInput): Promise<CorrectedExpense>
}

export class HttpOcrService implements OcrService {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}

  async get(expenseId: string): Promise<ExpenseOcr> {
    const response = await this.api.request<ApiExpenseOcr>(
      `/expenses/${encodeURIComponent(expenseId)}/ocr`,
      { authenticated: true },
    )
    if (!response || !response.expense_id || !response.status || !response.category_id || !response.expense_date) {
      throw new Error('A API retornou o resultado da leitura em formato inválido.')
    }
    return {
      expenseId: response.expense_id,
      amount: String(response.amount),
      categoryId: response.category_id,
      expenseDate: response.expense_date,
      status: response.status,
      ocrStatus: parseOcrStatus(response.ocr_status),
      extraction: parseExtraction(response.extraction),
    }
  }

  async correct(expenseId: string, input: OcrCorrectionInput): Promise<CorrectedExpense> {
    const body: ApiOcrCorrection = {
      amount: input.amount,
      category_id: input.categoryId,
      expense_date: input.expenseDate,
    }
    let response: ApiOcrCorrected
    try {
      response = await this.api.request<ApiOcrCorrected>(
        `/expenses/${encodeURIComponent(expenseId)}/ocr`,
        { method: 'PATCH', authenticated: true, body: JSON.stringify(body) },
      )
    } catch (error) {
      throw classifyExpenseError(error)
    }
    if (
      !response ||
      !response.id ||
      !response.status ||
      (response.policy_status !== null && !isPolicyStatus(response.policy_status)) ||
      !Array.isArray(response.policy_reasons) ||
      response.policy_reasons.some((reason) => typeof reason !== 'string')
    ) {
      throw new Error('A API não confirmou a correção da despesa.')
    }
    return {
      id: response.id,
      amount: String(response.amount),
      categoryId: response.category_id,
      expenseDate: response.expense_date,
      status: response.status,
      policyStatus: response.policy_status,
      policyReasons: response.policy_reasons,
    }
  }
}

export const ocrService = new HttpOcrService()
