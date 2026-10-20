import AsyncStorage from '@react-native-async-storage/async-storage'
import type { PendingExpense, PendingExpenseStore } from './types'

const STORAGE_KEY = '@credly/pending-expenses/v1'

export class AsyncPendingExpenseStore implements PendingExpenseStore {
  private listeners = new Set<(items: PendingExpense[]) => void>()

  async list() {
    const value = await AsyncStorage.getItem(STORAGE_KEY)
    if (!value) return []
    try {
      const parsed: unknown = JSON.parse(value)
      return Array.isArray(parsed) ? parsed as PendingExpense[] : []
    } catch {
      return []
    }
  }

  async save(item: PendingExpense) {
    const items = await this.list()
    if (!items.some((current) => current.localId === item.localId)) items.push(item)
    await this.persist(items)
  }

  async replace(item: PendingExpense) {
    const items = (await this.list()).map((current) =>
      current.localId === item.localId ? item : current)
    await this.persist(items)
  }

  async remove(localId: string) {
    await this.persist((await this.list()).filter((item) => item.localId !== localId))
  }

  subscribe(listener: (items: PendingExpense[]) => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private async persist(items: PendingExpense[]) {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    this.listeners.forEach((listener) => listener(items))
  }
}

export const pendingExpenseStore = new AsyncPendingExpenseStore()
