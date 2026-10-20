import { OfflineExpenseSync } from './offline-sync'
import type { PendingExpense, PendingExpenseStore, SyncedExpense } from './types'

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}))

class MemoryStore implements PendingExpenseStore {
  items: PendingExpense[] = []
  listeners = new Set<(items: PendingExpense[]) => void>()
  async list() { return [...this.items] }
  async save(item: PendingExpense) { this.items.push(item); this.emit() }
  async replace(item: PendingExpense) { this.items = this.items.map((x) => x.localId === item.localId ? item : x); this.emit() }
  async remove(id: string) { this.items = this.items.filter((x) => x.localId !== id); this.emit() }
  subscribe(listener: (items: PendingExpense[]) => void) { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  emit() { this.listeners.forEach((listener) => listener(this.items)) }
}

const pending: PendingExpense = {
  localId: '11111111-1111-4111-8111-111111111111',
  tripId: 'trip', categoryId: 'category', amount: '42.50',
  expenseDate: '2026-10-19', receiptUri: 'file:///receipt.jpg',
  receiptContentType: 'image/jpeg', receiptSizeBytes: 100,
  idempotencyKey: '11111111-1111-4111-8111-111111111111',
  status: 'aguardando_envio', createdAt: '2026-10-19T12:00:00Z', attempts: 0,
}

const synced: SyncedExpense = {
  id: 'expense', policy_status: 'alerta', policy_reasons: ['Acima do limite'],
  idempotency_key: pending.idempotencyKey,
}

it('mantém a despesa local após falha e sincroniza uma única vez na reconexão', async () => {
  const store = new MemoryStore(); await store.save(pending)
  const api = { synchronize: jest.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(synced) }
  const removeLocalReceipt = jest.fn()
  const sync = new OfflineExpenseSync(store, api as never, removeLocalReceipt)
  const results: SyncedExpense[] = []; sync.onResult((result) => results.push(result))

  await sync.flush()
  expect(store.items).toHaveLength(1)
  expect(store.items[0]).toMatchObject({ status: 'aguardando_envio', attempts: 1 })
  expect(results).toEqual([])

  await Promise.all([sync.flush(), sync.flush()])
  expect(store.items).toEqual([])
  expect(api.synchronize).toHaveBeenCalledTimes(2)
  expect(api.synchronize.mock.calls[0][0].idempotencyKey).toBe(
    api.synchronize.mock.calls[1][0].idempotencyKey,
  )
  expect(results).toEqual([synced])
  expect(removeLocalReceipt).toHaveBeenCalledWith('file:///receipt.jpg')
})
