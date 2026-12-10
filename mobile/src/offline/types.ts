import type { PreparedReceipt } from '../travel/receipt-media'

/** Prefixo do id provisório de uma viagem criada offline; as despesas dela apontam para esse id até a viagem sincronizar. */
export const LOCAL_TRIP_PREFIX = 'local-trip-'

export function isLocalTripId(id: string) {
  return id.startsWith(LOCAL_TRIP_PREFIX)
}

export type QueueOwner = {
  userId: string
  tenantId: string
}

type PendingBase = {
  localId: string
  owner: QueueOwner
  createdAt: string
  attempts: number
  status: 'pending' | 'failed'
  lastError?: string
}

export type PendingTrip = PendingBase & {
  kind: 'trip'
  originCity: string
  startDate: string
}

export type PendingExpense = PendingBase & {
  kind: 'expense'
  tripId: string
  tripLabel: string
  categoryId: string
  categoryName: string
  amount: string
  expenseDate: string
  idempotencyKey: string
  receipt?: PreparedReceipt
  objectKey?: string
  /** O servidor recusou a foto (422 na confirmação) ou a nota já é de outra despesa (409): reenviá-la não resolve, só descartar e registrar de novo com outra. */
  receiptRejected?: boolean
  /** Motivo tipado da última recusa do servidor, para a lista de pendências dar um rótulo próprio. */
  failure?: ExpenseFailure
}

/** Recusas de despesa que merecem rótulo e orientação próprios (as demais mostram só o motivo do servidor). */
export type ExpenseFailure = 'duplicate-receipt' | 'future-date'

export type PendingOperation = PendingTrip | PendingExpense

export interface OfflineQueueStore {
  list(owner: QueueOwner): Promise<PendingOperation[]>
  save(item: PendingOperation): Promise<void>
  update(item: PendingOperation): Promise<void>
  remove(owner: QueueOwner, localId: string): Promise<void>
  resolveTrip(owner: QueueOwner, localTripId: string, remoteTripId: string): Promise<void>
  subscribe(owner: QueueOwner, listener: (items: PendingOperation[]) => void): () => void
}

export type QueueTripInput = {
  originCity: string
  startDate: string
  /** Chave da tentativa online que falhou por falta de rede: o servidor repete a viagem em vez de duplicá-la. */
  idempotencyKey?: string
}

export type QueueExpenseInput = {
  tripId: string
  tripLabel: string
  categoryId: string
  categoryName: string
  amount: string
  expenseDate: string
  idempotencyKey: string
  receipt?: PreparedReceipt
  objectKey?: string
}

export interface OfflineQueue {
  list(owner: QueueOwner): Promise<PendingOperation[]>
  subscribe(owner: QueueOwner, listener: (items: PendingOperation[]) => void): () => void
  start(owner: QueueOwner): () => void
  enqueueTrip(owner: QueueOwner, input: QueueTripInput): Promise<PendingTrip>
  enqueueExpense(owner: QueueOwner, input: QueueExpenseInput): Promise<PendingExpense>
  retry(owner: QueueOwner, localId: string): Promise<void>
  /** Descarta um item (e, no caso de viagem, as despesas que dependem dela) e apaga a foto guardada. */
  discard(owner: QueueOwner, localId: string): Promise<void>
  flush(owner: QueueOwner): Promise<void>
}
