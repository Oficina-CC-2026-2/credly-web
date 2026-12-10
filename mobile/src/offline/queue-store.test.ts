import AsyncStorage from '@react-native-async-storage/async-storage'
import { AsyncOfflineQueueStore } from './queue-store'
import type { PendingExpense, PendingOperation, PendingTrip, QueueOwner } from './types'

const owner: QueueOwner = { userId: 'user-1', tenantId: 'tenant-1' }
const other: QueueOwner = { userId: 'user-2', tenantId: 'tenant-1' }

const trip = (localId: string, who = owner): PendingTrip => ({
  kind: 'trip', localId, owner: who, originCity: 'Curitiba', startDate: '2026-10-20',
  createdAt: '2026-10-20T10:00:00.000Z', attempts: 0, status: 'pending',
})

const expense = (localId: string, tripId: string, who = owner): PendingExpense => ({
  kind: 'expense', localId, owner: who, tripId, tripLabel: 'Curitiba', categoryId: 'cat-1', categoryName: 'Transporte',
  amount: '45.00', expenseDate: '2026-10-21', idempotencyKey: `key-${localId}`,
  createdAt: '2026-10-21T10:00:00.000Z', attempts: 0, status: 'pending',
})

beforeEach(async () => { await AsyncStorage.clear() })

describe('AsyncOfflineQueueStore', () => {
  it('sobrevive ao fechamento do app: uma instância nova lê o que a anterior gravou', async () => {
    await new AsyncOfflineQueueStore().save(expense('e1', 'trip-1'))

    const afterRestart = new AsyncOfflineQueueStore()

    expect(await afterRestart.list(owner)).toEqual([expense('e1', 'trip-1')])
  })

  it('não perde itens quando várias gravações chegam ao mesmo tempo', async () => {
    const store = new AsyncOfflineQueueStore()

    await Promise.all(Array.from({ length: 25 }, (_, index) => store.save(expense(`e${index}`, 'trip-1'))))

    expect(await store.list(owner)).toHaveLength(25)
  })

  it('não duplica o mesmo item gravado duas vezes', async () => {
    const store = new AsyncOfflineQueueStore()
    await store.save(trip('t1'))
    await store.save(trip('t1'))

    expect(await store.list(owner)).toHaveLength(1)
  })

  it('atualiza e remove só o item pedido, sem ressuscitar o que foi removido', async () => {
    const store = new AsyncOfflineQueueStore()
    await store.save(trip('t1'))
    await store.save(trip('t2'))

    await store.update({ ...trip('t1'), attempts: 2, status: 'failed', lastError: 'recusada' })
    await store.remove(owner, 't2')
    await store.update({ ...trip('t2'), attempts: 9 })

    expect(await store.list(owner)).toEqual([{ ...trip('t1'), attempts: 2, status: 'failed', lastError: 'recusada' }])
  })

  it('resolveTrip tira a viagem local e aponta as despesas dela para o id definitivo', async () => {
    const store = new AsyncOfflineQueueStore()
    await store.save(trip('local-trip-1'))
    await store.save(expense('e1', 'local-trip-1'))
    await store.save(expense('e2', 'trip-existente'))
    await store.save(expense('e3', 'local-trip-1', other))

    await store.resolveTrip(owner, 'local-trip-1', 'trip-remote')

    const mine = await store.list(owner)
    expect(mine.map((item) => [item.localId, item.kind === 'expense' ? item.tripId : null])).toEqual([
      ['e1', 'trip-remote'],
      ['e2', 'trip-existente'],
    ])
    expect((await store.list(other))[0]).toMatchObject({ tripId: 'local-trip-1' })
  })

  it('isola os itens de cada pessoa: ouvintes só recebem os próprios e param ao cancelar', async () => {
    const store = new AsyncOfflineQueueStore()
    const mine = jest.fn()
    const theirs = jest.fn()
    const stop = store.subscribe(owner, mine)
    store.subscribe(other, theirs)

    await store.save(trip('t1'))
    await store.save(trip('t2', other))
    const callsBeforeStop = mine.mock.calls.length
    stop()
    await store.save(trip('t3'))

    for (const [items] of mine.mock.calls) expect(items.every((item: PendingOperation) => item.owner.userId === 'user-1')).toBe(true)
    expect(mine).toHaveBeenLastCalledWith([trip('t1')])
    expect(mine).toHaveBeenCalledTimes(callsBeforeStop)
    expect(theirs).toHaveBeenLastCalledWith([trip('t2', other)])
    expect(await store.list(owner)).toHaveLength(2)
  })

  it('ignora dados corrompidos ou de formato desconhecido em vez de quebrar o app', async () => {
    await AsyncStorage.setItem('@credly/offline-queue/v1', '{não é json')
    expect(await new AsyncOfflineQueueStore().list(owner)).toEqual([])

    await AsyncStorage.setItem('@credly/offline-queue/v1', JSON.stringify([{ kind: 'outra-coisa' }, null, trip('ok')]))
    expect(await new AsyncOfflineQueueStore().list(owner)).toEqual([trip('ok')])
  })

  it('uma falha de gravação chega a quem pediu e não trava as gravações seguintes', async () => {
    const store = new AsyncOfflineQueueStore()
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('sem espaço'))

    await expect(store.save(trip('t1'))).rejects.toThrow('sem espaço')
    await store.save(trip('t2'))

    expect((await store.list(owner)).map((item: PendingOperation) => item.localId)).toEqual(['t2'])
  })
})
