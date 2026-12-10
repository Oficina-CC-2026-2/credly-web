import AsyncStorage from '@react-native-async-storage/async-storage'
import type { ExpenseCategory } from '../travel/expense-service'
import type { TripSummary } from '../travel/trip-service'
import type { QueueOwner } from './types'

function key(owner: QueueOwner, value: 'trips' | 'categories') {
  return `@credly/references/v1/${owner.tenantId}/${owner.userId}/${value}`
}

async function read<T>(storageKey: string): Promise<T[]> {
  const stored = await AsyncStorage.getItem(storageKey)
  if (!stored) return []
  try {
    const parsed: unknown = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed as T[] : []
  } catch {
    return []
  }
}

export interface OfflineReferenceCache {
  trips(owner: QueueOwner): Promise<TripSummary[]>
  saveTrips(owner: QueueOwner, trips: TripSummary[]): Promise<void>
  categories(owner: QueueOwner): Promise<ExpenseCategory[]>
  saveCategories(owner: QueueOwner, categories: ExpenseCategory[]): Promise<void>
}

export const offlineReferenceCache: OfflineReferenceCache = {
  trips: (owner) => read<TripSummary>(key(owner, 'trips')),
  saveTrips: (owner, trips) => AsyncStorage.setItem(key(owner, 'trips'), JSON.stringify(trips)),
  categories: (owner) => read<ExpenseCategory>(key(owner, 'categories')),
  saveCategories: (owner, categories) => AsyncStorage.setItem(key(owner, 'categories'), JSON.stringify(categories)),
}
