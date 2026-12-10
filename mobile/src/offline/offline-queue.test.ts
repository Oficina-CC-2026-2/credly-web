import AsyncStorage from '@react-native-async-storage/async-storage'
import NetInfo from '@react-native-community/netinfo'
import {
  ApiError, ApiUnavailableError, DuplicateReceiptError, FutureExpenseDateError, InvalidReceiptError, SessionExpiredError,
} from '../auth/errors'
import { loadForeignErrors } from '../test/foreign-errors'
import { makeQueue, owner, photo, tick } from '../test/offline'
import { RETRY_INTERVAL_MS, tripIdempotencyKey } from './offline-queue'
import type { PendingExpense } from './types'

const base = {
  tripId: 'trip-1',
  tripLabel: 'Curitiba',
  categoryId: 'cat-1',
  categoryName: 'Transporte',
  amount: '45.00',
  expenseDate: '2026-10-21',
}

const expenseInput = (key: string, overrides: Partial<Parameters<ReturnType<typeof makeQueue>['queue']['enqueueExpense']>[1]> = {}) =>
  ({ ...base, idempotencyKey: key, ...overrides })

beforeEach(async () => {
  await AsyncStorage.clear()
  jest.clearAllMocks()
})

describe('fila offline: envio', () => {
  it('envia a viagem e depois as despesas dela, com o id definitivo, a nota e a chave de idempotência', async () => {
    const { queue, network, files } = makeQueue()
    const trip = await queue.enqueueTrip(owner, { originCity: 'Curitiba', startDate: '2026-10-20' })
    await queue.enqueueExpense(owner, expenseInput('key-1', { tripId: trip.localId, receipt: photo }))

    await queue.flush(owner)

    // A chave da viagem é o UUID do id local: nasce com o item e é a mesma em toda tentativa.
    expect(network.trips.create).toHaveBeenCalledWith({
      origin_city: 'Curitiba',
      start_date: '2026-10-20',
      idempotencyKey: tripIdempotencyKey(trip),
    })
    expect(tripIdempotencyKey(trip)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(network.receipts.upload).toHaveBeenCalledWith(
      expect.objectContaining({ uri: expect.stringContaining('offline-receipts/local-expense-') }),
      expect.any(Function),
    )
    expect(network.expenses.create).toHaveBeenCalledWith({
      tripId: 'trip-remote',
      categoryId: 'cat-1',
      amount: '45.00',
      expenseDate: '2026-10-21',
      objectKey: 'tenant-1/receipts/r.jpg',
      idempotencyKey: 'key-1',
    })
    expect(await queue.list(owner)).toEqual([])
    expect(files.stored.size).toBe(0)
  })

  it('guarda a foto no aparelho ao enfileirar e não a copia quando a nota já foi enviada', async () => {
    const { queue, files } = makeQueue()
    await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))
    await queue.enqueueExpense(owner, expenseInput('key-2', { receipt: photo, objectKey: 'tenant-1/receipts/ja-enviada.jpg' }))

    expect(files.persist).toHaveBeenCalledTimes(1)
    const [first, second] = await queue.list(owner) as PendingExpense[]
    expect(first!.receipt!.uri).toContain('offline-receipts/')
    expect(second!.receipt).toBeUndefined()
    expect(second!.objectKey).toBe('tenant-1/receipts/ja-enviada.jpg')
  })

  it('apaga a foto copiada quando a gravação na fila falha', async () => {
    const { queue, files } = makeQueue()
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('sem espaço'))

    await expect(queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))).rejects.toThrow('sem espaço')

    expect(files.stored.size).toBe(0)
    expect(await queue.list(owner)).toEqual([])
  })

  it('sem rede mantém tudo pendente, conta a tentativa e não tenta os itens seguintes', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValue(new ApiUnavailableError())
    await queue.enqueueExpense(owner, expenseInput('key-1'))
    await queue.enqueueExpense(owner, expenseInput('key-2'))

    await queue.flush(owner)

    expect(network.expenses.create).toHaveBeenCalledTimes(1)
    const items = await queue.list(owner)
    expect(items.map((item) => item.status)).toEqual(['pending', 'pending'])
    expect(items[0]).toMatchObject({ attempts: 1, lastError: expect.stringContaining('Não foi possível conectar') })
    expect(items[1]).toMatchObject({ attempts: 0 })
  })

  it('reenvia com a mesma chave quando a resposta se perdeu, sem duplicar', async () => {
    const { queue, network } = makeQueue()
    // O servidor gravou a despesa mas a resposta não chegou: o app só vê a falha de rede.
    network.expenses.create.mockRejectedValueOnce(new ApiUnavailableError())
    await queue.enqueueExpense(owner, expenseInput('chave-estavel'))

    await queue.flush(owner)
    await queue.flush(owner)

    expect(network.expenses.create).toHaveBeenCalledTimes(2)
    const keys = network.expenses.create.mock.calls.map(([input]) => input.idempotencyKey)
    expect(keys).toEqual(['chave-estavel', 'chave-estavel'])
    expect(await queue.list(owner)).toEqual([])
  })

  it('guarda o object_key quando a criação falha depois do envio da nota e não reenvia a foto', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValueOnce(new ApiUnavailableError())
    await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))

    await queue.flush(owner)
    expect((await queue.list(owner))[0]).toMatchObject({ objectKey: 'tenant-1/receipts/r.jpg', status: 'pending' })

    await queue.flush(owner)

    expect(network.receipts.upload).toHaveBeenCalledTimes(1)
    expect(network.expenses.create).toHaveBeenLastCalledWith(expect.objectContaining({ objectKey: 'tenant-1/receipts/r.jpg' }))
    expect(await queue.list(owner)).toEqual([])
  })

  it('sessão expirada deixa o item pendente para quando a pessoa entrar de novo', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValue(new SessionExpiredError())
    await queue.enqueueExpense(owner, expenseInput('key-1'))

    await queue.flush(owner)

    expect((await queue.list(owner))[0]).toMatchObject({ status: 'pending', lastError: expect.stringContaining('sessão expirou') })
  })
})

describe('fila offline: erros que não somem em silêncio', () => {
  it('marca conflito (409) e validação (422) como falha visível e segue para os demais', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create
      .mockRejectedValueOnce(new ApiError('A viagem já foi encerrada.', 409))
      .mockRejectedValueOnce(new ApiError('amount: valor deve ser maior que zero', 422))
      .mockResolvedValueOnce({ id: 'ok' })
    await queue.enqueueExpense(owner, expenseInput('key-1'))
    await queue.enqueueExpense(owner, expenseInput('key-2'))
    await queue.enqueueExpense(owner, expenseInput('key-3'))

    await queue.flush(owner)

    const items = await queue.list(owner)
    expect(items.map((item) => [item.status, item.lastError])).toEqual([
      ['failed', 'A viagem já foi encerrada.'],
      ['failed', 'amount: valor deve ser maior que zero'],
    ])
    expect(network.expenses.create).toHaveBeenCalledTimes(3)
  })

  it('não reenvia item recusado sozinho; retry reenvia com a mesma chave', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValueOnce(new ApiError('A viagem já foi encerrada.', 409))
    await queue.enqueueExpense(owner, expenseInput('key-1'))
    await queue.flush(owner)
    await queue.flush(owner)
    expect(network.expenses.create).toHaveBeenCalledTimes(1)

    const [failed] = await queue.list(owner)
    await queue.retry(owner, failed!.localId)

    expect(network.expenses.create).toHaveBeenCalledTimes(2)
    expect(network.expenses.create.mock.calls[1]![0].idempotencyKey).toBe('key-1')
    expect(await queue.list(owner)).toEqual([])
  })

  it('viagem recusada bloqueia as despesas dela; descartar apaga viagem, despesas e fotos', async () => {
    const { queue, network, files } = makeQueue()
    network.trips.create.mockRejectedValueOnce(new ApiError('Cidade de origem inválida', 422))
    const trip = await queue.enqueueTrip(owner, { originCity: 'X', startDate: '2026-10-20' })
    await queue.enqueueExpense(owner, expenseInput('key-1', { tripId: trip.localId, receipt: photo }))
    const other = await queue.enqueueExpense(owner, expenseInput('key-2', { tripId: 'trip-existente' }))

    await queue.flush(owner)

    expect(network.expenses.create).toHaveBeenCalledTimes(1)
    expect(network.expenses.create).toHaveBeenCalledWith(expect.objectContaining({ tripId: 'trip-existente' }))
    const items = await queue.list(owner)
    expect(items.find((item) => item.localId === trip.localId)).toMatchObject({ status: 'failed', lastError: 'Cidade de origem inválida' })
    expect(files.stored.size).toBe(1)

    await queue.discard(owner, trip.localId)

    expect(await queue.list(owner)).toEqual([])
    expect(other.status).toBe('pending')
    expect(files.stored.size).toBe(0)
  })

  it('descartar uma despesa apaga só a foto dela', async () => {
    const { queue, files } = makeQueue()
    const first = await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))
    await queue.enqueueExpense(owner, expenseInput('key-2', { receipt: photo }))

    await queue.discard(owner, first.localId)

    expect((await queue.list(owner)).map((item) => item.localId)).toHaveLength(1)
    expect(files.stored.size).toBe(1)
  })

  it('foto que sumiu do aparelho vira falha com mensagem clara, sem enviar a despesa', async () => {
    const { queue, network, files } = makeQueue()
    await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))
    files.stored.clear()

    await queue.flush(owner)

    expect(network.expenses.create).not.toHaveBeenCalled()
    expect((await queue.list(owner))[0]).toMatchObject({ status: 'failed', lastError: expect.stringContaining('foto da nota não está mais') })
  })
})

describe('fila offline: chave de idempotência da viagem (POST /trips)', () => {
  it('reenvia a viagem com a mesma chave depois de uma tentativa sem rede', async () => {
    const { queue, network } = makeQueue()
    network.trips.create.mockRejectedValueOnce(new ApiUnavailableError())
    const trip = await queue.enqueueTrip(owner, { originCity: 'Curitiba', startDate: '2026-10-20' })

    await queue.flush(owner)
    expect((await queue.list(owner))[0]).toMatchObject({ status: 'pending', attempts: 1 })
    await queue.flush(owner)

    expect(network.trips.create).toHaveBeenCalledTimes(2)
    const keys = network.trips.create.mock.calls.map(([input]) => input.idempotencyKey)
    expect(keys[0]).toBe(keys[1])
    expect(keys[0]).toBe(tripIdempotencyKey(trip))
    expect(await queue.list(owner)).toEqual([])
  })

  it('usa a chave da tentativa online que falhou por rede, para o servidor repetir em vez de duplicar', async () => {
    const { queue, network } = makeQueue()
    const key = '7a7e94cc-b2ec-4aac-91d8-a8a7247d6871'
    const trip = await queue.enqueueTrip(owner, { originCity: 'Curitiba', startDate: '2026-10-20', idempotencyKey: key })

    await queue.flush(owner)

    expect(tripIdempotencyKey(trip)).toBe(key)
    expect(network.trips.create).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: key }))
  })
})

describe('fila offline: nota duplicada (409) e data no futuro (422)', () => {
  it('nota duplicada vira falha visível com rótulo próprio, pede outra foto e não é reenviada', async () => {
    const { queue, network, files } = makeQueue()
    network.expenses.create.mockRejectedValueOnce(new DuplicateReceiptError())
    await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))
    await queue.enqueueExpense(owner, expenseInput('key-2'))

    await queue.flush(owner)
    await queue.flush(owner)

    const items = await queue.list(owner) as PendingExpense[]
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      status: 'failed',
      receiptRejected: true,
      failure: 'duplicate-receipt',
      lastError: 'Esta nota fiscal já foi usada em outra despesa da empresa.',
    })
    // A segunda despesa seguiu; a duplicada não volta a ser enviada nas rodadas seguintes.
    expect(network.expenses.create).toHaveBeenCalledTimes(2)
    expect(files.stored.size).toBe(1)
  })

  it('data no futuro vira falha visível com rótulo próprio, mas pode ser reenviada depois', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValueOnce(new FutureExpenseDateError())
    await queue.enqueueExpense(owner, expenseInput('key-1'))

    await queue.flush(owner)

    const [failed] = await queue.list(owner) as PendingExpense[]
    expect(failed).toMatchObject({ status: 'failed', failure: 'future-date' })
    expect(failed!.receiptRejected).toBeUndefined()
    expect(failed!.lastError).toContain('futuro')

    await queue.retry(owner, failed!.localId)
    expect(network.expenses.create.mock.calls[1]![0].idempotencyKey).toBe('key-1')
    expect(await queue.list(owner)).toEqual([])
  })

  it('o rótulo da recusa anterior não sobra quando a recusa seguinte é outra', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create
      .mockRejectedValueOnce(new FutureExpenseDateError())
      .mockRejectedValueOnce(new ApiError('A viagem já foi encerrada.', 409))
    await queue.enqueueExpense(owner, expenseInput('key-1'))
    await queue.flush(owner)
    const [first] = await queue.list(owner) as PendingExpense[]
    expect(first!.failure).toBe('future-date')

    await queue.retry(owner, first!.localId)

    const [second] = await queue.list(owner) as PendingExpense[]
    expect(second).toMatchObject({ status: 'failed', lastError: 'A viagem já foi encerrada.' })
    expect(second!.failure).toBeUndefined()
  })
})

describe('fila offline: confirmação da nota (POST /uploads/receipts/confirm)', () => {
  it('foto recusada (422) vira falha visível que pede outra foto: não reenvia, não grava object_key e segue para os demais', async () => {
    const { queue, network, files } = makeQueue()
    network.receipts.upload.mockRejectedValueOnce(new InvalidReceiptError('Conteúdo do arquivo não corresponde ao formato declarado'))
    await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))
    await queue.enqueueExpense(owner, expenseInput('key-2'))

    await queue.flush(owner)

    const [rejected] = await queue.list(owner) as PendingExpense[]
    expect(await queue.list(owner)).toHaveLength(1)
    expect(rejected).toMatchObject({
      status: 'failed', receiptRejected: true, attempts: 1, lastError: expect.stringContaining('Tire ou escolha outra foto'),
    })
    expect(rejected!.objectKey).toBeUndefined()
    // A despesa sem nota, depois dela, foi enviada normalmente; a recusada não chegou a ser criada.
    expect(network.expenses.create).toHaveBeenCalledTimes(1)
    expect(network.expenses.create).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'key-2' }))
    // A foto continua no aparelho até a pessoa descartar a despesa.
    expect(files.stored.size).toBe(1)
  })

  it('a foto recusada não é reenviada em rodadas seguintes', async () => {
    const { queue, network } = makeQueue()
    network.receipts.upload.mockRejectedValue(new InvalidReceiptError())
    await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))

    await queue.flush(owner)
    await queue.flush(owner)
    await queue.flush(owner)

    expect(network.receipts.upload).toHaveBeenCalledTimes(1)
    expect(network.expenses.create).not.toHaveBeenCalled()
  })

  it('descartar a despesa de foto recusada apaga o item e a foto', async () => {
    const { queue, network, files } = makeQueue()
    network.receipts.upload.mockRejectedValueOnce(new InvalidReceiptError())
    const expense = await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))
    await queue.flush(owner)

    await queue.discard(owner, expense.localId)

    expect(await queue.list(owner)).toEqual([])
    expect(files.stored.size).toBe(0)
  })

  it('armazenamento indisponível (503) na confirmação mantém o item pendente e a próxima rodada reenvia a foto', async () => {
    const { queue, network } = makeQueue()
    network.receipts.upload.mockRejectedValueOnce(new ApiError('Armazenamento de notas indisponível', 503))
    await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))

    await queue.flush(owner)
    expect((await queue.list(owner))[0]).toMatchObject({ status: 'pending', attempts: 1 })
    expect((await queue.list(owner) as PendingExpense[])[0]!.objectKey).toBeUndefined()
    expect((await queue.list(owner) as PendingExpense[])[0]!.receiptRejected).toBeUndefined()

    await queue.flush(owner)

    expect(network.receipts.upload).toHaveBeenCalledTimes(2)
    expect(await queue.list(owner)).toEqual([])
  })
})

describe('fila offline: rodadas e conectividade', () => {
  it('um retry pedido durante uma rodada em andamento é enviado na rodada seguinte', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValueOnce(new ApiError('Categoria inválida', 422))
    const failing = await queue.enqueueExpense(owner, expenseInput('key-failed'))
    await queue.flush(owner)
    expect((await queue.list(owner))[0]!.status).toBe('failed')

    let release: () => void = () => undefined
    network.expenses.create.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ id: 'a' }) }))
    await queue.enqueueExpense(owner, expenseInput('key-slow'))
    const running = queue.flush(owner)
    await tick()
    const retrying = queue.retry(owner, failing.localId)
    await tick()
    release()
    await Promise.all([running, retrying])

    const keys = network.expenses.create.mock.calls.map(([input]) => input.idempotencyKey)
    expect(keys).toEqual(['key-failed', 'key-slow', 'key-failed'])
    expect(await queue.list(owner)).toEqual([])
  })

  it('não mistura itens de pessoas diferentes no mesmo aparelho', async () => {
    const { queue, network } = makeQueue()
    const other = { userId: 'user-2', tenantId: 'tenant-1' }
    await queue.enqueueExpense(other, expenseInput('key-other'))
    await queue.enqueueExpense(owner, expenseInput('key-mine'))

    await queue.flush(owner)

    expect(network.expenses.create).toHaveBeenCalledTimes(1)
    expect(network.expenses.create).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'key-mine' }))
    expect(await queue.list(other)).toHaveLength(1)
  })

  it('start sincroniza quando a rede volta, ignora o estado offline e remove o ouvinte ao parar', async () => {
    const { queue, network } = makeQueue()
    const unsubscribe = jest.fn()
    jest.mocked(NetInfo.addEventListener).mockReturnValueOnce(unsubscribe)
    await queue.enqueueExpense(owner, expenseInput('key-1'))

    const stop = queue.start(owner)
    const listener = jest.mocked(NetInfo.addEventListener).mock.calls[0]![0]
    listener({ isConnected: false, isInternetReachable: false } as never)
    await tick()
    expect(network.expenses.create).not.toHaveBeenCalled()

    listener({ isConnected: true, isInternetReachable: true } as never)
    await tick()
    expect(network.expenses.create).toHaveBeenCalledTimes(1)
    expect(await queue.list(owner)).toEqual([])

    stop()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('tenta de novo a cada minuto enquanto a rede aparece como disponível', async () => {
    jest.useFakeTimers()
    try {
      const { queue, network } = makeQueue()
      await queue.enqueueExpense(owner, expenseInput('key-1'))
      jest.mocked(NetInfo.fetch).mockResolvedValue({ isConnected: true, isInternetReachable: true } as never)

      const stop = queue.start(owner)
      await jest.advanceTimersByTimeAsync(RETRY_INTERVAL_MS)

      expect(network.expenses.create).toHaveBeenCalled()
      stop()
      network.expenses.create.mockClear()
      await queue.enqueueExpense(owner, expenseInput('key-2'))
      await jest.advanceTimersByTimeAsync(RETRY_INTERVAL_MS * 2)
      expect(network.expenses.create).not.toHaveBeenCalled()
    } finally {
      jest.mocked(NetInfo.fetch).mockResolvedValue({ isConnected: false, isInternetReachable: false } as never)
      jest.useRealTimers()
    }
  })
})

// Regressão do achado A3: erros criados por outra avaliação do módulo `auth/errors` (classes
// distintas, `instanceof` falso) precisam levar a fila às mesmas decisões que os do próprio app.
describe('fila offline: erros vindos de outra cópia do módulo de erros', () => {
  const foreign = loadForeignErrors()

  it.each([
    ['sem rede', () => new foreign.ApiUnavailableError()],
    ['sessão expirada', () => new foreign.SessionExpiredError()],
    ['credenciais recusadas', () => new foreign.InvalidCredentialsError()],
    ['servidor indisponível (503)', () => new foreign.ApiError('O serviço está temporariamente indisponível.', 503)],
    ['limite de tentativas (429)', () => new foreign.ApiError('Muitas tentativas.', 429)],
  ])('%s deixa o item pendente e interrompe a rodada', async (_label, makeError) => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValue(makeError())
    await queue.enqueueExpense(owner, expenseInput('key-1'))
    await queue.enqueueExpense(owner, expenseInput('key-2'))

    await queue.flush(owner)

    expect(network.expenses.create).toHaveBeenCalledTimes(1)
    const items = await queue.list(owner)
    expect(items.map((item) => item.status)).toEqual(['pending', 'pending'])
    expect(items[0]).toMatchObject({ attempts: 1 })
  })

  it('nota duplicada (409) vira falha visível com rótulo próprio e pede outra foto', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValueOnce(new foreign.DuplicateReceiptError())
    await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))

    await queue.flush(owner)

    expect((await queue.list(owner))[0]).toMatchObject({
      status: 'failed', receiptRejected: true, failure: 'duplicate-receipt',
    })
  })

  it('data no futuro (422) vira falha visível com rótulo próprio, sem marcar a foto como recusada', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValueOnce(new foreign.FutureExpenseDateError())
    await queue.enqueueExpense(owner, expenseInput('key-1'))

    await queue.flush(owner)

    const [failed] = await queue.list(owner) as PendingExpense[]
    expect(failed).toMatchObject({ status: 'failed', failure: 'future-date' })
    expect(failed!.receiptRejected).toBeUndefined()
  })

  it('foto recusada na confirmação (422) vira falha visível que pede outra foto', async () => {
    const { queue, network } = makeQueue()
    network.receipts.upload.mockRejectedValueOnce(new foreign.InvalidReceiptError('formato'))
    await queue.enqueueExpense(owner, expenseInput('key-1', { receipt: photo }))

    await queue.flush(owner)

    expect((await queue.list(owner))[0]).toMatchObject({ status: 'failed', receiptRejected: true, attempts: 1 })
    expect(network.expenses.create).not.toHaveBeenCalled()
  })

  it('conflito comum (409) de ApiError da outra cópia continua sendo falha definitiva', async () => {
    const { queue, network } = makeQueue()
    network.expenses.create.mockRejectedValueOnce(new foreign.ApiError('A viagem já foi encerrada.', 409))
    await queue.enqueueExpense(owner, expenseInput('key-1'))

    await queue.flush(owner)

    const [failed] = await queue.list(owner) as PendingExpense[]
    expect(failed).toMatchObject({ status: 'failed', lastError: 'A viagem já foi encerrada.' })
    expect(failed!.failure).toBeUndefined()
  })
})
