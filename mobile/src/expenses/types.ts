export type ExpenseCategory = { id: string; name: string; active: boolean }
export type OpenTrip = { id: string; origin_city: string; start_date: string; status: 'aberta' }

export type PendingExpense = {
  localId: string
  tripId: string
  categoryId: string
  amount: string
  expenseDate: string
  receiptUri: string | null
  receiptContentType: 'image/jpeg' | 'image/png'
  receiptSizeBytes: number
  idempotencyKey: string
  status: 'aguardando_envio'
  createdAt: string
  attempts: number
  lastError?: string
}

export type SyncedExpense = {
  id: string
  policy_status: 'conforme' | 'alerta' | 'violacao'
  policy_reasons: string[]
  idempotency_key: string
}

export interface PendingExpenseStore {
  list(): Promise<PendingExpense[]>
  save(item: PendingExpense): Promise<void>
  replace(item: PendingExpense): Promise<void>
  remove(localId: string): Promise<void>
  subscribe(listener: (items: PendingExpense[]) => void): () => void
}
