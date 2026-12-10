import AsyncStorage from '@react-native-async-storage/async-storage'
import type { OfflineQueueStore, PendingOperation, QueueOwner } from './types'

const STORAGE_KEY = '@credly/offline-queue/v1'

function sameOwner(left: QueueOwner, right: QueueOwner) {
  return left.userId === right.userId && left.tenantId === right.tenantId
}

function isOperation(value: unknown): value is PendingOperation {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<PendingOperation>
  return (item.kind === 'trip' || item.kind === 'expense')
    && typeof item.localId === 'string'
    && typeof item.owner?.userId === 'string'
    && typeof item.owner?.tenantId === 'string'
    && (item.status === 'pending' || item.status === 'failed')
}

export class AsyncOfflineQueueStore implements OfflineQueueStore {
  private write = Promise.resolve()
  private listeners = new Set<{ owner: QueueOwner; listener: (items: PendingOperation[]) => void }>()

  async list(owner: QueueOwner) {
    await this.write
    return (await this.readAll()).filter((item) => sameOwner(item.owner, owner))
  }

  async save(item: PendingOperation) {
    await this.mutate((items) => items.some((current) => current.localId === item.localId)
      ? items
      : [...items, item])
  }

  async update(item: PendingOperation) {
    await this.mutate((items) => items.map((current) => current.localId === item.localId ? item : current))
  }

  async remove(owner: QueueOwner, localId: string) {
    await this.mutate((items) => items.filter((item) => !(sameOwner(item.owner, owner) && item.localId === localId)))
  }

  async resolveTrip(owner: QueueOwner, localTripId: string, remoteTripId: string) {
    await this.mutate((items) => items.flatMap((item) => {
      if (!sameOwner(item.owner, owner)) return [item]
      if (item.kind === 'trip' && item.localId === localTripId) return []
      if (item.kind === 'expense' && item.tripId === localTripId) return [{ ...item, tripId: remoteTripId }]
      return [item]
    }))
  }

  subscribe(owner: QueueOwner, listener: (items: PendingOperation[]) => void) {
    const entry = { owner, listener }
    this.listeners.add(entry)
    return () => { this.listeners.delete(entry) }
  }

  private async readAll(): Promise<PendingOperation[]> {
    const stored = await AsyncStorage.getItem(STORAGE_KEY)
    if (!stored) return []
    try {
      const parsed: unknown = JSON.parse(stored)
      return Array.isArray(parsed) ? parsed.filter(isOperation) : []
    } catch {
      return []
    }
  }

  private async mutate(change: (items: PendingOperation[]) => PendingOperation[]) {
    const operation = this.write.then(async () => {
      const next = change(await this.readAll())
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      for (const { owner, listener } of this.listeners) {
        listener(next.filter((item) => sameOwner(item.owner, owner)))
      }
    })
    this.write = operation.catch(() => undefined)
    await operation
  }
}

export const offlineQueueStore = new AsyncOfflineQueueStore()
