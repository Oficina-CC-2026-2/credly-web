import { MobileApiClient, mobileApiClient } from '../auth/api-client'
import type { PolicyStatus } from './expense-service'

/** Estados da nota publicados pelo servidor (ReceiptOcrStatus): `receipt.ocr_status`. */
export type OcrStatus = 'pendente' | 'processando' | 'concluido' | 'falhou' | 'erro'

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

type ExtractionResponse = {
  amount?: string | number | null
  category_id?: string | null
  expense_date?: string | null
  confidence?: string | number | null
}

type ExpenseOcrResponse = {
  expense_id: string
  amount: string | number
  category_id: string
  expense_date: string
  status: string
  ocr_status: string | null
  extraction: ExtractionResponse | null
}

type ExpenseResponse = {
  id: string
  amount: string | number
  category_id: string
  expense_date: string
  status: string
  policy_status: string | null
  policy_reasons: unknown
}

const OCR_STATUSES: OcrStatus[] = ['pendente', 'processando', 'concluido', 'falhou', 'erro']
const POLICY_STATUSES: PolicyStatus[] = ['conforme', 'alerta', 'violacao']

export function parseOcrStatus(value: unknown): OcrStatus | null {
  return OCR_STATUSES.includes(value as OcrStatus) ? value as OcrStatus : null
}

function parseConfidence(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : null
}

function parseExtraction(value: ExtractionResponse | null | undefined): OcrExtraction | null {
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
    const response = await this.api.request<ExpenseOcrResponse>(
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
    const response = await this.api.request<ExpenseResponse>(
      `/expenses/${encodeURIComponent(expenseId)}/ocr`,
      {
        method: 'PATCH',
        authenticated: true,
        body: JSON.stringify({
          amount: input.amount,
          category_id: input.categoryId,
          expense_date: input.expenseDate,
        }),
      },
    )
    if (
      !response ||
      !response.id ||
      !response.status ||
      (response.policy_status !== null && !POLICY_STATUSES.includes(response.policy_status as PolicyStatus)) ||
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
      policyStatus: response.policy_status as PolicyStatus | null,
      policyReasons: response.policy_reasons as string[],
    }
  }
}

export const ocrService = new HttpOcrService()
