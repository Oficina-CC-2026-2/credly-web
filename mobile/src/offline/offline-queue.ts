import NetInfo, { type NetInfoState } from '@react-native-community/netinfo'
import {
  isDuplicateReceiptError, isFutureExpenseDateError, isInvalidCredentialsError, isInvalidReceiptError,
  isSessionExpiredError, isTransientError,
} from '../auth/errors'
import { expenseService, newIdempotencyKey, type ExpenseService } from '../travel/expense-service'
import { receiptUploader, type ReceiptUploader } from '../travel/receipt-service'
import { tripService, type TripService } from '../travel/trip-service'
import { persistReceipt, removePersistedReceipt, resolveReceiptUri } from './receipt-storage'
import { offlineQueueStore } from './queue-store'
import {
  isLocalTripId, LOCAL_TRIP_PREFIX,
  type ExpenseFailure, type OfflineQueue, type OfflineQueueStore, type PendingExpense, type PendingOperation, type PendingTrip,
  type QueueExpenseInput, type QueueOwner, type QueueTripInput,
} from './types'

/** Intervalo da nova tentativa quando há pendências e a rede segue "conectada" sem evento novo (sinal fraco, portal cativo). */
export const RETRY_INTERVAL_MS = 60_000

export class MissingReceiptError extends Error {
  constructor() {
    super('A foto da nota não está mais neste aparelho. Descarte esta despesa e registre-a de novo.')
    this.name = 'MissingReceiptError'
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível sincronizar. Tente novamente.'
}

/**
 * Falhas que não dizem nada sobre o item (rede, timeout, 5xx, 429, sessão expirada) deixam-no
 * pendente e interrompem a rodada. Qualquer outra (4xx como 409 e 422, dado inválido, foto
 * ausente) é uma recusa definitiva: o item vira `failed` e fica visível para a pessoa decidir.
 */
function failsForNow(error: unknown) {
  return isTransientError(error)
    || isSessionExpiredError(error)
    || isInvalidCredentialsError(error)
}

/**
 * Chave de idempotência de `POST /trips` para uma viagem da fila: o UUID do id local, que nasce
 * com o item e sobrevive a tentativas e reinícios do app. É o único ponto que a decide; quem a
 * envia ao servidor (e quando) é `HttpTripService.create`.
 */
export function tripIdempotencyKey(trip: Pick<PendingTrip, 'localId'>) {
  return trip.localId.slice(LOCAL_TRIP_PREFIX.length)
}

function failureOf(error: unknown): ExpenseFailure | undefined {
  if (isDuplicateReceiptError(error)) return 'duplicate-receipt'
  if (isFutureExpenseDateError(error)) return 'future-date'
  return undefined
}

type QueueDependencies = {
  trips: TripService
  expenses: ExpenseService
  receipts: ReceiptUploader
}

type ReceiptFiles = {
  persist: typeof persistReceipt
  resolve: typeof resolveReceiptUri
  remove: typeof removePersistedReceipt
}

type FlushRun = { promise: Promise<void>; again: boolean }

function ownerKey(owner: QueueOwner) {
  return `${owner.tenantId}/${owner.userId}`
}

export class DeviceOfflineQueue implements OfflineQueue {
  private readonly runs = new Map<string, FlushRun>()

  constructor(
    private readonly store: OfflineQueueStore = offlineQueueStore,
    private readonly services: QueueDependencies = {
      trips: tripService,
      expenses: expenseService,
      receipts: receiptUploader,
    },
    private readonly files: ReceiptFiles = {
      persist: persistReceipt,
      resolve: resolveReceiptUri,
      remove: removePersistedReceipt,
    },
  ) {}

  list(owner: QueueOwner) {
    return this.store.list(owner)
  }

  subscribe(owner: QueueOwner, listener: (items: PendingOperation[]) => void) {
    return this.store.subscribe(owner, listener)
  }

  /** Sincroniza quando a rede volta e, enquanto houver pendência, tenta de novo a cada minuto. */
  start(owner: QueueOwner) {
    const attempt = (state: NetInfoState) => {
      if (state.isConnected && state.isInternetReachable !== false) void this.flush(owner).catch(() => undefined)
    }
    const unsubscribe = NetInfo.addEventListener(attempt)
    const check = () => { void NetInfo.fetch().then(attempt).catch(() => undefined) }
    check()
    const timer = setInterval(check, RETRY_INTERVAL_MS)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  }

  async enqueueTrip(owner: QueueOwner, input: QueueTripInput) {
    const trip: PendingTrip = {
      kind: 'trip',
      localId: `${LOCAL_TRIP_PREFIX}${input.idempotencyKey ?? newIdempotencyKey()}`,
      owner,
      originCity: input.originCity,
      startDate: input.startDate,
      createdAt: new Date().toISOString(),
      attempts: 0,
      status: 'pending',
    }
    await this.store.save(trip)
    return trip
  }

  async enqueueExpense(owner: QueueOwner, input: QueueExpenseInput) {
    const localId = `local-expense-${newIdempotencyKey()}`
    // Com `objectKey` a nota já está no storage do servidor; sem ele a foto precisa ficar no aparelho.
    const receipt = input.receipt && !input.objectKey
      ? await this.files.persist(localId, input.receipt)
      : undefined
    const expense: PendingExpense = {
      kind: 'expense',
      localId,
      owner,
      tripId: input.tripId,
      tripLabel: input.tripLabel,
      categoryId: input.categoryId,
      categoryName: input.categoryName,
      amount: input.amount,
      expenseDate: input.expenseDate,
      idempotencyKey: input.idempotencyKey,
      receipt,
      objectKey: input.objectKey,
      createdAt: new Date().toISOString(),
      attempts: 0,
      status: 'pending',
    }
    try {
      await this.store.save(expense)
    } catch (error) {
      if (receipt) await this.files.remove(receipt.uri).catch(() => undefined)
      throw error
    }
    return expense
  }

  async retry(owner: QueueOwner, localId: string) {
    const item = (await this.store.list(owner)).find((candidate) => candidate.localId === localId)
    if (!item) return
    await this.store.update({ ...item, status: 'pending', lastError: undefined })
    await this.flush(owner)
  }

  async discard(owner: QueueOwner, localId: string) {
    const items = await this.store.list(owner)
    const target = items.find((candidate) => candidate.localId === localId)
    if (!target) return
    // As despesas de uma viagem descartada não têm mais a quem se ligar.
    const doomed = target.kind === 'trip'
      ? [target, ...items.filter((item) => item.kind === 'expense' && item.tripId === target.localId)]
      : [target]
    for (const item of doomed) {
      await this.store.remove(owner, item.localId)
      if (item.kind === 'expense' && item.receipt) await this.files.remove(item.receipt.uri).catch(() => undefined)
    }
  }

  /** Uma rodada por pessoa; um pedido que chega durante a rodada garante outra logo depois. */
  flush(owner: QueueOwner) {
    const key = ownerKey(owner)
    const active = this.runs.get(key)
    if (active) {
      active.again = true
      return active.promise
    }
    const run: FlushRun = { again: false, promise: Promise.resolve() }
    run.promise = (async () => {
      do {
        run.again = false
        await this.performFlush(owner)
      } while (run.again)
    })().finally(() => { this.runs.delete(key) })
    this.runs.set(key, run)
    return run.promise
  }

  private async performFlush(owner: QueueOwner) {
    const trips = (await this.store.list(owner)).filter((item): item is PendingTrip => item.kind === 'trip')
    for (const trip of trips) {
      if (trip.status === 'failed') continue
      try {
        const remote = await this.services.trips.create({
          origin_city: trip.originCity,
          start_date: trip.startDate,
          idempotencyKey: tripIdempotencyKey(trip),
        })
        await this.store.resolveTrip(owner, trip.localId, remote.id)
      } catch (error) {
        if (await this.fail(trip, error)) return
      }
    }

    // Relê depois das viagens: as despesas delas acabaram de ganhar o id definitivo.
    const expenses = (await this.store.list(owner)).filter((item): item is PendingExpense => item.kind === 'expense')
    for (const expense of expenses) {
      if (expense.status === 'failed' || isLocalTripId(expense.tripId)) continue
      let current = expense
      try {
        if (current.receipt && !current.objectKey) {
          const uri = await this.files.resolve(current.receipt.uri)
          if (!uri) throw new MissingReceiptError()
          const objectKey = await this.services.receipts.upload({ ...current.receipt, uri }, () => undefined)
          // Grava o `object_key` já: se a criação falhar, a próxima rodada não reenvia a foto.
          current = { ...current, objectKey }
          await this.store.update(current)
        }
        await this.services.expenses.create({
          tripId: current.tripId,
          categoryId: current.categoryId,
          amount: current.amount,
          expenseDate: current.expenseDate,
          objectKey: current.objectKey,
          idempotencyKey: current.idempotencyKey,
        })
        await this.store.remove(owner, current.localId)
        if (current.receipt) await this.files.remove(current.receipt.uri).catch(() => undefined)
      } catch (error) {
        // Foto recusada na confirmação, ou nota já usada em outra despesa (409): o item fica `failed`
        // (sem nova tentativa com a mesma foto) e marcado para a lista pedir outra foto. O
        // `object_key` do envio recusado na confirmação não é gravado.
        const rejected = isInvalidReceiptError(error) || isDuplicateReceiptError(error)
        if (await this.fail(rejected ? { ...current, receiptRejected: true } : current, error)) return
      }
    }
  }

  /** Registra a falha no item; devolve `true` quando a rodada deve parar. */
  private async fail(item: PendingOperation, error: unknown) {
    const later = failsForNow(error)
    await this.store.update({
      ...item,
      // Reescrito a cada falha: o rótulo de uma recusa antiga não pode sobrar numa recusa nova.
      ...(item.kind === 'expense' ? { failure: failureOf(error) } : {}),
      attempts: item.attempts + 1,
      status: later ? 'pending' : 'failed',
      lastError: errorMessage(error),
    })
    return later
  }
}

export const offlineQueue = new DeviceOfflineQueue()
