import { File } from 'expo-file-system'
import { MobileApiClient } from '../auth/api-client'
import type { ExpenseCategory, OpenTrip, PendingExpense, SyncedExpense } from './types'

type UploadGrant = {
  upload_url: string
  object_key: string
  required_headers: Record<string, string>
}

export class ExpenseApi {
  constructor(
    private readonly api = new MobileApiClient(),
    private readonly upload = async (grant: UploadGrant, uri: string) => {
      const file = new File(uri)
      const response = await fetch(grant.upload_url, {
        method: 'PUT', headers: grant.required_headers, body: file,
      })
      if (!response.ok) throw new Error('Falha ao enviar a nota')
    },
  ) {}

  categories() {
    return this.api.request<ExpenseCategory[]>('/categories', { authenticated: true })
  }

  openTrips() {
    return this.api.request<OpenTrip[]>('/trips', { authenticated: true })
  }

  async synchronize(item: PendingExpense): Promise<SyncedExpense> {
    let objectKey: string | undefined
    if (item.receiptUri) {
      const grant = await this.api.request<UploadGrant>('/uploads/receipts', {
        method: 'POST', authenticated: true,
        body: JSON.stringify({
          content_type: item.receiptContentType,
          size_bytes: item.receiptSizeBytes,
          idempotency_key: item.idempotencyKey,
        }),
      })
      await this.upload(grant, item.receiptUri)
      objectKey = grant.object_key
    }
    return this.api.request<SyncedExpense>(`/trips/${item.tripId}/expenses`, {
      method: 'POST', authenticated: true,
      body: JSON.stringify({
        category_id: item.categoryId,
        amount: item.amount,
        expense_date: item.expenseDate,
        idempotency_key: item.idempotencyKey,
        ...(objectKey ? { object_key: objectKey } : {}),
      }),
    })
  }
}

export const expenseApi = new ExpenseApi()
