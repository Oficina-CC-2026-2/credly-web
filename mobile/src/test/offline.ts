import { DeviceOfflineQueue } from '../offline/offline-queue'
import { AsyncOfflineQueueStore } from '../offline/queue-store'
import type { QueueOwner } from '../offline/types'
import type { ExpenseService } from '../travel/expense-service'
import type { PreparedReceipt } from '../travel/receipt-media'
import type { ReceiptUploader } from '../travel/receipt-service'
import type { TripService } from '../travel/trip-service'

export const owner: QueueOwner = { userId: 'user-1', tenantId: 'tenant-1' }

export const photo: PreparedReceipt = { uri: 'file:///cache/foto.jpg', contentType: 'image/jpeg', sizeBytes: 1000 }

/** Deixa as promessas pendentes (e as gravações do AsyncStorage simulado) terminarem. */
export const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Serviços de rede falsos: por padrão tudo funciona, e cada teste troca o que quiser falhar. */
export function makeNetwork() {
  const trips = {
    list: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue({ id: 'trip-remote', origin_city: 'Curitiba', start_date: '2026-10-20', status: 'aberta' }),
    get: jest.fn().mockResolvedValue({
      id: 'trip-1', origin_city: 'Curitiba', start_date: '2026-10-20', status: 'aberta', expenses: [], totals_by_category: [], total: '0.00',
    }),
    close: jest.fn(),
    reopen: jest.fn(),
  } satisfies Record<keyof TripService, jest.Mock>
  const expenses = {
    listCategories: jest.fn().mockResolvedValue([{ id: 'cat-1', name: 'Transporte', active: true }]),
    create: jest.fn().mockResolvedValue({ id: 'exp-remote', policyStatus: 'conforme', policyReasons: [], ocrStatus: null, status: 'registrada' }),
    update: jest.fn(),
    remove: jest.fn(),
  } satisfies Record<keyof ExpenseService, jest.Mock>
  const receipts = {
    upload: jest.fn().mockResolvedValue('tenant-1/receipts/r.jpg'),
    read: jest.fn(),
  } satisfies Record<keyof ReceiptUploader, jest.Mock>
  return { trips, expenses, receipts }
}

/** Arquivos da nota em memória: `persist` copia, `resolve` acha, `remove` apaga. */
export function makeFiles() {
  const stored = new Set<string>()
  return {
    stored,
    persist: jest.fn(async (localId: string, receipt: PreparedReceipt) => {
      const uri = `file:///documents/offline-receipts/${localId}.jpg`
      stored.add(uri)
      return { ...receipt, uri }
    }),
    resolve: jest.fn(async (uri: string) => (stored.has(uri) ? uri : null)),
    remove: jest.fn(async (uri: string) => { stored.delete(uri) }),
  }
}

export function makeQueue() {
  const network = makeNetwork()
  const files = makeFiles()
  const store = new AsyncOfflineQueueStore()
  const queue = new DeviceOfflineQueue(store, network, files)
  return { queue, store, network, files }
}
