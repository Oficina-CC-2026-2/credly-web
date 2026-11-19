import { formatCurrency, formatDate } from '../format'
import type { OcrResultDto, Trip, TripDetail, TripReviewDto } from '../types'

// Dados fictícios do painel de aprovação. Só são devolvidos com VITE_DEMO_MODE=true
// (ver features/auth/services/demo-mode); sem o modo, os erros da API chegam às telas.

type DemoExpense = {
  id: string
  categoryId: string
  categoryName: string
  date: string
  amount: string
  receiptKey: string
  merchant: string
  cnpj: string
  description: string
}

const DEMO_EXPENSES: DemoExpense[] = [
  {
    id: 'exp-1',
    categoryId: 'cat-hosp',
    categoryName: 'Hospedagem',
    date: '2026-10-22',
    amount: '890.00',
    receiptKey: 'demo/receipts/hotel-joinville.jpg',
    merchant: 'HOTEL JOINVILLE SUITES LTDA',
    cnpj: '12.345.678/0001-90',
    description: 'Diária Hospedagem Standard',
  },
  {
    id: 'exp-2',
    categoryId: 'cat-alim',
    categoryName: 'Alimentação',
    date: '2026-10-23',
    amount: '310.00',
    receiptKey: 'demo/receipts/restaurante-joinville.jpg',
    merchant: 'RESTAURANTE SABOR BRASIL',
    cnpj: '98.765.432/0001-10',
    description: 'Refeição Almoço Executivo',
  },
  {
    id: 'exp-3',
    categoryId: 'cat-transp',
    categoryName: 'Transporte',
    date: '2026-10-24',
    amount: '185.00',
    receiptKey: 'demo/receipts/combustivel-joinville.jpg',
    merchant: 'POSTO IPIRANGA JOINVILLE',
    cnpj: '45.678.901/0001-23',
    description: 'Abastecimento / Transporte',
  },
]

const DEMO_TOTAL = '1385.00'

export function demoTripDetail(trip: Trip): TripDetail {
  return {
    trip,
    total: DEMO_TOTAL,
    expenses: DEMO_EXPENSES.map((expense) => ({
      id: expense.id,
      date: expense.date,
      categoryName: expense.categoryName,
      amount: expense.amount,
      status: 'validado',
      policyStatus: 'conforme',
      policyReasons: [],
      hasReceipt: true,
      ocrStatus: 'concluido',
      objectKey: expense.receiptKey,
    })),
  }
}

export function demoTripReview(trip: Trip): TripReviewDto {
  return {
    id: trip.id,
    tenant_id: trip.tenantId,
    user_id: trip.userId,
    origin_city: trip.originCity,
    start_date: trip.startDate,
    end_date: trip.endDate,
    status: trip.status,
    total: DEMO_TOTAL,
    totals_by_category: DEMO_EXPENSES.map((expense) => ({
      category_id: expense.categoryId,
      category_name: expense.categoryName,
      total: expense.amount,
      expense_count: 1,
    })),
    expenses: DEMO_EXPENSES.map((expense) => ({
      id: expense.id,
      category_id: expense.categoryId,
      amount: expense.amount,
      expense_date: expense.date,
      status: 'validado',
      policy_status: 'conforme',
      policy_reasons: [],
      ocr_status: 'concluido',
      receipt: { object_key: expense.receiptKey },
    })),
  }
}

export function demoExpenseOcr(expenseId: string): OcrResultDto {
  const expense = DEMO_EXPENSES.find((item) => item.id === expenseId) ?? DEMO_EXPENSES[0]
  return {
    amount: expense.amount,
    category_id: expense.categoryId,
    expense_date: expense.date,
    status: 'validado',
    ocr_status: 'concluido',
    extraction: {
      amount: expense.amount,
      category_id: expense.categoryId,
      expense_date: expense.date,
      confidence: '0.98',
    },
  }
}

// Nota fiscal ilustrativa (imagem SVG embutida) no lugar do arquivo privado do armazenamento.
export function demoReceiptUrl(objectKey: string): string {
  const expense = DEMO_EXPENSES.find((item) => item.receiptKey === objectKey) ?? DEMO_EXPENSES[0]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="520" viewBox="0 0 400 520" fill="#f8fafc">
    <rect width="400" height="520" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" rx="8"/>
    <rect x="20" y="20" width="360" height="70" fill="#f1f5f9" rx="4"/>
    <text x="200" y="48" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="middle">DANFE NFC-e - NOTA FISCAL</text>
    <text x="200" y="70" font-family="Arial, sans-serif" font-size="12" fill="#475569" text-anchor="middle">${expense.merchant}</text>
    <line x1="20" y1="105" x2="380" y2="105" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="4"/>
    <text x="30" y="130" font-family="Arial, sans-serif" font-size="12" fill="#334155">CNPJ: ${expense.cnpj}</text>
    <text x="30" y="150" font-family="Arial, sans-serif" font-size="12" fill="#334155">Data de Emissão: ${formatDate(expense.date)}</text>
    <line x1="20" y1="170" x2="380" y2="170" stroke="#cbd5e1" stroke-width="1"/>
    <text x="30" y="195" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#0f172a">ITEM / DESCRIÇÃO</text>
    <text x="30" y="218" font-family="Arial, sans-serif" font-size="12" fill="#334155">${expense.description}</text>
    <line x1="20" y1="240" x2="380" y2="240" stroke="#cbd5e1" stroke-width="1"/>
    <text x="30" y="272" font-family="Arial, sans-serif" font-size="15" font-weight="bold" fill="#0f172a">VALOR TOTAL: ${formatCurrency(expense.amount)}</text>
    <text x="30" y="296" font-family="Arial, sans-serif" font-size="12" fill="#166534">✓ Reconhecido via OCR (Confiança: 98%)</text>
    <rect x="140" y="315" width="120" height="120" fill="#f8fafc" stroke="#94a3b8" stroke-width="1"/>
    <text x="200" y="375" font-family="Arial, sans-serif" font-size="11" fill="#64748b" text-anchor="middle">[QR CODE SEFAZ]</text>
    <text x="200" y="395" font-family="Arial, sans-serif" font-size="9" fill="#94a3b8" text-anchor="middle">Consulta via Chave de Acesso</text>
    <text x="200" y="475" font-family="Arial, sans-serif" font-size="10" fill="#94a3b8" text-anchor="middle">Chave: 3526 1012 3456 7800 0190 6500 1000 0012 3410</text>
  </svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}
