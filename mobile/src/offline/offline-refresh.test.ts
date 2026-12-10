import AsyncStorage from '@react-native-async-storage/async-storage'
import { MobileApiClient } from '../auth/api-client'
import { initialTokens, MemoryTokenStorage, rotatingServer } from '../test/auth-server'
import { makeFiles, makeNetwork, owner } from '../test/offline'
import { HttpExpenseService } from '../travel/expense-service'
import { HttpTripService } from '../travel/trip-service'
import { DeviceOfflineQueue } from './offline-queue'
import { AsyncOfflineQueueStore } from './queue-store'

const expenseResponse = {
  id: 'exp-remote', policy_status: 'conforme', policy_reasons: [], ocr_status: null, status: 'registrada',
}

// Servidor que rotaciona o refresh, com o cliente HTTP real compartilhado entre a fila e a tela.
function setup() {
  const server = rotatingServer((url, init) => {
    if (init?.method === 'POST' && url.pathname.endsWith('/expenses')) return expenseResponse
    if (url.pathname === '/trips') return { items: [], total: 0 }
    return { ok: true }
  })
  const storage = new MemoryTokenStorage()
  storage.tokens = { ...initialTokens }
  const client = new MobileApiClient('http://api.test', storage, server.fetcher)
  const queue = new DeviceOfflineQueue(
    new AsyncOfflineQueueStore(),
    { ...makeNetwork(), trips: new HttpTripService(client), expenses: new HttpExpenseService(client) },
    makeFiles(),
  )
  return { server, storage, client, queue }
}

const expense = (key: string) => ({
  tripId: 'trip-1',
  tripLabel: 'Curitiba',
  categoryId: 'cat-1',
  categoryName: 'Transporte',
  amount: '45.00',
  expenseDate: '2026-10-21',
  idempotencyKey: key,
})

beforeEach(async () => {
  await AsyncStorage.clear()
  jest.clearAllMocks()
})

// Regressão (rotação do refresh): a fila sincronizando e a tela pedindo dados ao mesmo tempo,
// com o access expirado, não podem gastar o mesmo refresh token duas vezes.
describe('fila offline com renovação de sessão', () => {
  it('a sincronização e uma requisição da tela com 401 simultâneo compartilham um único refresh', async () => {
    const { server, storage, client, queue } = setup()
    await queue.enqueueExpense(owner, expense('key-1'))
    await queue.enqueueExpense(owner, expense('key-2'))
    await queue.enqueueExpense(owner, expense('key-3'))
    server.expireAccess()

    await Promise.all([
      queue.flush(owner),
      new HttpTripService(client).list(),
      new HttpTripService(client).list(),
    ])

    expect(server.refreshesSeen).toEqual(['refresh-0'])
    expect(server.revoked).toBe(false)
    expect(await queue.list(owner)).toEqual([])
    expect(storage.tokens).toEqual({ accessToken: 'access-1', refreshToken: 'refresh-1' })
  })

  it('duas rodadas da fila com renovações em sequência usam sempre o refresh mais recente', async () => {
    const { server, storage, queue } = setup()
    await queue.enqueueExpense(owner, expense('key-1'))
    server.expireAccess()
    await queue.flush(owner)

    await queue.enqueueExpense(owner, expense('key-2'))
    server.expireAccess()
    await queue.flush(owner)

    expect(server.refreshesSeen).toEqual(['refresh-0', 'refresh-1'])
    expect(server.revoked).toBe(false)
    expect(await queue.list(owner)).toEqual([])
    expect(storage.tokens).toEqual({ accessToken: 'access-2', refreshToken: 'refresh-2' })
  })

  it('sem rede durante o refresh o item continua pendente e o refresh antigo é preservado para a próxima rodada', async () => {
    const { server, storage, queue } = setup()
    await queue.enqueueExpense(owner, expense('key-1'))
    server.expireAccess()
    const online = server.fetcher.getMockImplementation()!
    server.fetcher.mockImplementation(async (input, init) => {
      if (String(input).endsWith('/auth/refresh')) throw new TypeError('offline')
      return online(input, init)
    })

    await queue.flush(owner)

    expect(await queue.list(owner)).toEqual([expect.objectContaining({ status: 'pending', attempts: 1 })])
    expect(storage.tokens).toEqual({ accessToken: 'access-0', refreshToken: 'refresh-0' })
    expect(storage.clear).not.toHaveBeenCalled()

    server.fetcher.mockImplementation(online)
    await queue.flush(owner)

    expect(server.refreshesSeen).toEqual(['refresh-0'])
    expect(await queue.list(owner)).toEqual([])
  })
})
