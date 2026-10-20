import NetInfo from '@react-native-community/netinfo'
import { File } from 'expo-file-system'
import { expenseApi, type ExpenseApi } from './expense-api'
import { pendingExpenseStore } from './pending-expense-store'
import type { PendingExpenseStore, SyncedExpense } from './types'

export class OfflineExpenseSync {
  private running: Promise<void> | null = null
  private resultListeners = new Set<(result: SyncedExpense) => void>()

  constructor(
    private readonly store: PendingExpenseStore = pendingExpenseStore,
    private readonly api: ExpenseApi = expenseApi,
    private readonly removeLocalReceipt = (uri: string) => new File(uri).delete(),
  ) {}

  start() {
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) void this.flush()
    })
    void NetInfo.fetch().then((state) => {
      if (state.isConnected && state.isInternetReachable !== false) return this.flush()
    })
    return unsubscribe
  }

  flush() {
    if (this.running) return this.running
    this.running = this.performFlush().finally(() => { this.running = null })
    return this.running
  }

  onResult(listener: (result: SyncedExpense) => void) {
    this.resultListeners.add(listener)
    return () => { this.resultListeners.delete(listener) }
  }

  private async performFlush() {
    for (const item of await this.store.list()) {
      try {
        const result = await this.api.synchronize(item)
        await this.store.remove(item.localId)
        if (item.receiptUri) {
          try { this.removeLocalReceipt(item.receiptUri) } catch { /* File already absent. */ }
        }
        this.resultListeners.forEach((listener) => listener(result))
      } catch {
        await this.store.replace({
          ...item,
          attempts: item.attempts + 1,
          lastError: 'Aguardando conexão para tentar novamente',
        })
        break
      }
    }
  }
}

export const offlineExpenseSync = new OfflineExpenseSync()
