import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react-native'
import NetInfo from '@react-native-community/netinfo'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { ApiError, ApiUnavailableError, DuplicateReceiptError, FutureExpenseDateError, InvalidReceiptError } from '../auth/errors'
import type { AuthUser } from '../auth/types'
import { offlineReferenceCache } from '../offline/reference-cache'
import type { PendingExpense, PendingTrip } from '../offline/types'
import { useQueueDrained } from './PendingSync'
import { loadForeignErrors } from '../test/foreign-errors'
import { pickDate } from '../test/date'
import { makeQueue, owner, photo } from '../test/offline'
import { money } from './format'
import { localToday } from './expense-validation'
import { MobileWorkspace, type TravelServices } from './MobileWorkspace'
import type { TripSummary } from './trip-service'

const user: AuthUser = {
  id: owner.userId, name: 'Colaborador Teste', email: 'colaborador@credly.com', role: 'colaborador',
  tenantId: owner.tenantId, tenantName: 'Empresa Teste',
}

const curitiba: TripSummary = { id: 'trip-1', origin_city: 'Curitiba', start_date: '2026-10-20', status: 'aberta' }
const offlineError = () => new ApiUnavailableError()

function setup() {
  const { queue, network, files } = makeQueue()
  const services: TravelServices = {
    trips: network.trips,
    expenses: network.expenses,
    receipts: network.receipts,
    media: {
      capture: jest.fn().mockResolvedValue({ kind: 'ready', receipt: photo }),
      chooseFromGallery: jest.fn().mockResolvedValue({ kind: 'ready', receipt: photo }),
    },
    ocr: { get: jest.fn(), correct: jest.fn() },
    offline: { queue, references: offlineReferenceCache },
  }
  network.trips.list.mockResolvedValue([curitiba])
  const renderApp = () => render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)
  return { queue, network, files, services, renderApp }
}

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }))
const pending = (queue: ReturnType<typeof setup>['queue']) => queue.list(owner)

// Mensagem de falha curta: formatar uma instância de componente num `expect(...).toBeNull()` leva segundos.
const pendingCardGone = () => waitFor(() => {
  if (screen.queryByText(/Pendências de envio/)) throw new Error('O cartão de pendências ainda está na tela.')
})

async function fillExpenseAndSave() {
  fireEvent.press(await screen.findByText('Transporte'))
  fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '4500')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(false))
  // `act` assíncrono: o salvamento termina (ou é recusado) dentro dele, sem aviso de atualização fora do act.
  await act(async () => { press('Salvar despesa') })
}

function networkListener() {
  const calls = jest.mocked(NetInfo.addEventListener).mock.calls
  return calls[calls.length - 1]![0] as (state: { isConnected: boolean; isInternetReachable: boolean }) => void
}

beforeEach(async () => {
  await AsyncStorage.clear()
  jest.clearAllMocks()
})

describe('viagem criada sem rede', () => {
  it('guarda no aparelho, confirma e mostra a viagem como aguardando envio', async () => {
    const { queue, network, renderApp } = setup()
    network.trips.create.mockRejectedValue(offlineError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Nova viagem')
    fireEvent.changeText(await screen.findByPlaceholderText('Ex.: Curitiba'), 'Recife')
    pickDate('Data de início', '2026-12-01')
    press('Abrir viagem')

    expect(await screen.findByText('Viagem salva no aparelho')).toBeTruthy()
    expect(await pending(queue)).toEqual([expect.objectContaining({ kind: 'trip', originCity: 'Recife', startDate: '2026-12-01', status: 'pending' })])

    press('Voltar às viagens')
    expect(await screen.findByText('Início: 01/12/2026 • Aguardando envio')).toBeTruthy()
    expect(screen.getByText('Pendências de envio (1)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Registrar despesa em Recife' })).toBeTruthy()
  })

  it('recusa do servidor aparece na tela e nada vai para a fila', async () => {
    const { queue, network, renderApp } = setup()
    network.trips.create.mockRejectedValue(new ApiError('Cidade de origem inválida', 422))
    renderApp()
    await screen.findByText('Curitiba')

    press('Nova viagem')
    fireEvent.changeText(await screen.findByPlaceholderText('Ex.: Curitiba'), 'Recife')
    press('Abrir viagem')

    expect(await screen.findByText('Cidade de origem inválida')).toBeTruthy()
    expect(await pending(queue)).toEqual([])
  })

  it('avisa quando nem a fila do aparelho consegue guardar a viagem', async () => {
    const { queue, network, renderApp } = setup()
    network.trips.create.mockRejectedValue(offlineError())
    jest.spyOn(queue, 'enqueueTrip').mockRejectedValue(new Error('disco cheio'))
    renderApp()
    await screen.findByText('Curitiba')

    press('Nova viagem')
    fireEvent.changeText(await screen.findByPlaceholderText('Ex.: Curitiba'), 'Recife')
    press('Abrir viagem')

    expect(await screen.findByText(/não foi possível guardar a viagem neste aparelho/)).toBeTruthy()
  })
})

describe('despesa criada sem rede', () => {
  it('guarda no aparelho com a mesma chave de idempotência da tentativa online', async () => {
    const { queue, network, renderApp } = setup()
    network.expenses.create.mockRejectedValue(offlineError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    await fillExpenseAndSave()

    expect(await screen.findByText('Despesa salva no aparelho')).toBeTruthy()
    const [item] = await pending(queue) as PendingExpense[]
    expect(item).toMatchObject({
      kind: 'expense', tripId: 'trip-1', tripLabel: 'Curitiba', categoryId: 'cat-1', categoryName: 'Transporte',
      amount: '45.00', status: 'pending',
    })
    expect(item!.idempotencyKey).toBe(network.expenses.create.mock.calls[0]![0].idempotencyKey)
  })

  it('sem rede no envio da nota, guarda a foto no aparelho e segue com a despesa', async () => {
    const { queue, network, files, renderApp } = setup()
    network.receipts.upload.mockRejectedValue(offlineError())
    network.expenses.create.mockRejectedValue(offlineError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    press('Abrir câmera')
    fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))
    expect(await screen.findByText(/Sem conexão. A nota pode ficar guardada/)).toBeTruthy()
    press('Guardar nota no aparelho e continuar')
    expect(await screen.findByText(/A nota está guardada neste aparelho/)).toBeTruthy()
    await fillExpenseAndSave()

    expect(await screen.findByText('Despesa salva no aparelho')).toBeTruthy()
    const [item] = await pending(queue) as PendingExpense[]
    expect(item!.receipt!.uri).toContain('offline-receipts/')
    expect(item!.objectKey).toBeUndefined()
    expect(files.stored.size).toBe(1)
  })

  it('com a nota já enviada, a fila guarda só o object_key', async () => {
    const { queue, network, files, renderApp } = setup()
    network.expenses.create.mockRejectedValue(offlineError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    press('Abrir câmera')
    fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar para despesa' }))
    await fillExpenseAndSave()

    expect(await screen.findByText('Despesa salva no aparelho')).toBeTruthy()
    const [item] = await pending(queue) as PendingExpense[]
    expect(item).toMatchObject({ objectKey: 'tenant-1/receipts/r.jpg' })
    expect(item!.receipt).toBeUndefined()
    expect(files.persist).not.toHaveBeenCalled()
  })

  it('numa viagem criada offline vai direto para a fila, sem chamar o servidor', async () => {
    const { queue, network, renderApp } = setup()
    network.trips.list.mockResolvedValue([])
    const localTrip = await queue.enqueueTrip(owner, { originCity: 'Recife', startDate: '2026-10-20' })
    renderApp()

    fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em Recife' }))
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    await fillExpenseAndSave()

    expect(await screen.findByText('Despesa salva no aparelho')).toBeTruthy()
    expect(network.expenses.create).not.toHaveBeenCalled()
    const items = await pending(queue)
    expect(items).toHaveLength(2)
    expect(items[1]).toMatchObject({ kind: 'expense', tripId: localTrip.localId })
  })

  it('recusa do servidor ao registrar aparece na tela e a despesa não vai para a fila', async () => {
    const { queue, network, renderApp } = setup()
    network.expenses.create.mockRejectedValue(new ApiError('A viagem já foi encerrada.', 409))
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    await fillExpenseAndSave()

    expect(await screen.findByText('A viagem já foi encerrada.')).toBeTruthy()
    expect(await pending(queue)).toEqual([])
  })

  it('usa as categorias salvas quando não há rede', async () => {
    const { network, renderApp } = setup()
    await offlineReferenceCache.saveCategories(owner, [{ id: 'cat-9', name: 'Hospedagem', active: true }])
    network.expenses.listCategories.mockRejectedValue(offlineError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))

    expect(await screen.findByText('Hospedagem')).toBeTruthy()
    expect(screen.getByText('Sem conexão: categorias salvas neste aparelho.')).toBeTruthy()
  })
})

describe('lista de viagens sem rede', () => {
  it('mostra a última cópia salva com aviso', async () => {
    const { network, renderApp } = setup()
    await offlineReferenceCache.saveTrips(owner, [curitiba])
    network.trips.list.mockRejectedValue(offlineError())
    renderApp()

    expect(await screen.findByText('Curitiba')).toBeTruthy()
    expect(screen.getByText(/Sem conexão: estas são as viagens salvas neste aparelho/)).toBeTruthy()
    expect(screen.getByText('Total disponível quando houver conexão.')).toBeTruthy()
  })

  it('sem cópia, mostra o erro e lembra que dá para abrir uma viagem', async () => {
    const { network, renderApp } = setup()
    network.trips.list.mockRejectedValue(offlineError())
    renderApp()

    expect(await screen.findByText(/Não foi possível conectar ao Credly/)).toBeTruthy()
    expect(screen.getByText(/Você pode abrir uma nova viagem agora/)).toBeTruthy()
  })

  it('guarda a lista do servidor para a próxima vez sem rede', async () => {
    const { renderApp } = setup()
    renderApp()
    await screen.findByText('Curitiba')

    await waitFor(async () => expect(await offlineReferenceCache.trips(owner)).toEqual([curitiba]))
  })

  it('mostra no detalhe da viagem as despesas pendentes mesmo sem conseguir carregar o servidor', async () => {
    const { queue, network, renderApp } = setup()
    await queue.enqueueExpense(owner, {
      tripId: 'trip-1', tripLabel: 'Curitiba', categoryId: 'cat-1', categoryName: 'Transporte',
      amount: '45.00', expenseDate: '2026-10-21', idempotencyKey: 'key-1',
    })
    network.trips.get.mockRejectedValue(offlineError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Ver detalhes e despesas')

    expect(await screen.findByText(/Não foi possível conectar ao Credly/)).toBeTruthy()
    expect(screen.getByText('Pendências de envio (1)')).toBeTruthy()
    expect(screen.getByText(`Despesa: ${money('45.00')}`)).toBeTruthy()
  })
})

describe('sincronização', () => {
  it('quando a rede volta envia a fila, some das pendências e recarrega as viagens', async () => {
    const { queue, network, files, renderApp } = setup()
    const synced: TripSummary = { id: 'trip-remote', origin_city: 'Recife', start_date: '2026-12-01', status: 'aberta' }
    network.trips.list.mockResolvedValueOnce([]).mockResolvedValue([synced])
    network.trips.create.mockResolvedValue(synced)
    network.trips.get.mockResolvedValue({ ...synced, expenses: [], totals_by_category: [], total: '0.00' })
    const trip = await queue.enqueueTrip(owner, { originCity: 'Recife', startDate: '2026-12-01' })
    await queue.enqueueExpense(owner, {
      tripId: trip.localId, tripLabel: 'Recife', categoryId: 'cat-1', categoryName: 'Transporte',
      amount: '45.00', expenseDate: '2026-12-02', idempotencyKey: 'key-1', receipt: photo,
    })
    renderApp()
    expect(await screen.findByText('Pendências de envio (2)')).toBeTruthy()

    networkListener()({ isConnected: true, isInternetReachable: true })

    await pendingCardGone()
    expect(network.trips.create).toHaveBeenCalledWith({ origin_city: 'Recife', start_date: '2026-12-01', idempotencyKey: expect.any(String) })
    expect(network.expenses.create).toHaveBeenCalledWith(expect.objectContaining({ tripId: 'trip-remote', idempotencyKey: 'key-1', objectKey: 'tenant-1/receipts/r.jpg' }))
    expect(files.stored.size).toBe(0)
    expect(await screen.findByText('Início: 01/12/2026 • Aberta')).toBeTruthy()
  })

  it('o botão Sincronizar agora força uma rodada', async () => {
    const { queue, network, renderApp } = setup()
    await queue.enqueueExpense(owner, {
      tripId: 'trip-1', tripLabel: 'Curitiba', categoryId: 'cat-1', categoryName: 'Transporte',
      amount: '45.00', expenseDate: '2026-10-21', idempotencyKey: 'key-1',
    })
    renderApp()
    await screen.findByText('Pendências de envio (1)')

    press('Sincronizar agora')

    await waitFor(() => expect(network.expenses.create).toHaveBeenCalledTimes(1))
    await pendingCardGone()
  })
})

describe('erros do servidor na sincronização', () => {
  async function failedExpense() {
    const ctx = setup()
    ctx.network.expenses.create.mockRejectedValueOnce(new ApiError('A viagem já foi encerrada.', 409))
    await ctx.queue.enqueueExpense(owner, {
      tripId: 'trip-1', tripLabel: 'Curitiba', categoryId: 'cat-1', categoryName: 'Transporte',
      amount: '45.00', expenseDate: '2026-10-21', idempotencyKey: 'key-1', receipt: photo,
    })
    await ctx.queue.flush(owner)
    return ctx
  }

  const label = `despesa de ${money('45.00')} em Curitiba`

  it('mostra o motivo da recusa, que não some até a pessoa decidir', async () => {
    const { renderApp } = await failedExpense()
    renderApp()

    expect(await screen.findByText('Não foi enviada: A viagem já foi encerrada.')).toBeTruthy()
    expect(screen.getByText('1 com problema')).toBeTruthy()
    expect(screen.getByRole('button', { name: `Tentar novamente: ${label}` })).toBeTruthy()
  })

  it('tentar novamente reenvia com a mesma chave e limpa a pendência', async () => {
    const { network, renderApp } = await failedExpense()
    renderApp()
    await screen.findByText('Não foi enviada: A viagem já foi encerrada.')

    press(`Tentar novamente: ${label}`)

    await waitFor(() => expect(network.expenses.create).toHaveBeenCalledTimes(2))
    expect(network.expenses.create.mock.calls[1]![0].idempotencyKey).toBe('key-1')
    await pendingCardGone()
  })

  it('descartar pede confirmação e apaga o item e a foto guardada', async () => {
    const { queue, files, renderApp } = await failedExpense()
    renderApp()
    await screen.findByText('Não foi enviada: A viagem já foi encerrada.')
    expect(files.stored.size).toBe(1)

    press(`Descartar: ${label}`)
    expect(screen.getByText(/Os dados e a foto guardados no aparelho serão apagados/)).toBeTruthy()
    expect(await pending(queue)).toHaveLength(1)
    press('Manter')
    expect(await pending(queue)).toHaveLength(1)

    press(`Descartar: ${label}`)
    press(`Confirmar descarte: ${label}`)

    await pendingCardGone()
    expect(await pending(queue)).toEqual([])
    expect(files.stored.size).toBe(0)
  })

  it('despesa que espera uma viagem recusada diz isso e a viagem pode ser descartada com as despesas', async () => {
    const { queue, network, renderApp } = setup()
    network.trips.create.mockRejectedValue(new ApiError('Cidade de origem inválida', 422))
    const trip: PendingTrip = await queue.enqueueTrip(owner, { originCity: 'Recife', startDate: '2026-12-01' })
    await queue.enqueueExpense(owner, {
      tripId: trip.localId, tripLabel: 'Recife', categoryId: 'cat-1', categoryName: 'Transporte',
      amount: '45.00', expenseDate: '2026-12-02', idempotencyKey: 'key-1',
    })
    await queue.flush(owner)
    renderApp()

    expect(await screen.findByText('Não foi enviada: Cidade de origem inválida')).toBeTruthy()
    expect(screen.getByText('Espera a viagem de Recife ser enviada.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Registrar despesa em Recife' })).toBeNull()

    press('Descartar: viagem de Recife')
    expect(screen.getByText(/viagem e as despesas ligadas a ela/)).toBeTruthy()
    press('Confirmar descarte: viagem de Recife')

    await pendingCardGone()
    expect(await pending(queue)).toEqual([])
  })
})

describe('nota recusada na confirmação (422)', () => {
  const rejection = () => new InvalidReceiptError('Conteúdo do arquivo não corresponde ao formato declarado')

  // Mensagem curta: falhar `toBeNull()` com a árvore inteira leva segundos por tentativa.
  const buttonGone = (name: string) => {
    if (screen.queryByRole('button', { name })) throw new Error(`O botão "${name}" ainda está na tela.`)
  }

  it('na tela da nota mostra o erro, tira a prévia e não oferece reenviar nem guardar a mesma foto', async () => {
    const { network, services, renderApp } = setup()
    network.receipts.upload.mockRejectedValueOnce(rejection())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    press('Abrir câmera')
    fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))

    expect(await screen.findByText(/Tire ou escolha outra foto/)).toBeTruthy()
    await waitFor(() => { if (screen.queryByLabelText('Prévia da nota fiscal')) throw new Error('A prévia da foto recusada continua na tela.') })
    buttonGone('Tentar enviar novamente')
    buttonGone('Enviar nota')
    buttonGone('Guardar nota no aparelho e continuar')
    expect(screen.queryByText(/Sem conexão. A nota pode ficar guardada/)).toBeNull()
    expect(network.receipts.upload).toHaveBeenCalledTimes(1)
    // A pessoa pode escolher outra foto ou seguir sem nota.
    expect(screen.getByRole('button', { name: 'Abrir câmera' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Continuar sem nota' })).toBeTruthy()
    expect(services.media.capture).toHaveBeenCalledTimes(1)
  })

  it('com outra foto o erro some e o envio segue normalmente', async () => {
    const { network, renderApp } = setup()
    network.receipts.upload.mockRejectedValueOnce(rejection())
    renderApp()
    await screen.findByText('Curitiba')
    press('Registrar despesa em Curitiba')
    press('Abrir câmera')
    fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))
    await screen.findByText(/Tire ou escolha outra foto/)

    press('Abrir câmera')
    fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))

    expect(await screen.findByText(/Nota enviada com sucesso/)).toBeTruthy()
    await waitFor(() => { if (screen.queryByText(/Tire ou escolha outra foto/)) throw new Error('O erro da foto anterior continua na tela.') })
    expect(network.receipts.upload).toHaveBeenCalledTimes(2)
  })

  it('na fila mostra o motivo, orienta a registrar de novo com outra foto e não oferece "Tentar novamente"', async () => {
    const { queue, network, renderApp } = setup()
    network.receipts.upload.mockRejectedValueOnce(rejection())
    await queue.enqueueExpense(owner, {
      tripId: 'trip-1', tripLabel: 'Curitiba', categoryId: 'cat-1', categoryName: 'Transporte',
      amount: '45.00', expenseDate: '2026-10-21', idempotencyKey: 'key-1', receipt: photo,
    })
    await queue.flush(owner)
    renderApp()

    expect(await screen.findByText(/Não foi enviada: A nota foi recusada pelo servidor/)).toBeTruthy()
    expect(screen.getByText(/Descarte esta despesa e registre-a de novo com outra foto/)).toBeTruthy()
    const label = `despesa de ${money('45.00')} em Curitiba`
    buttonGone(`Tentar novamente: ${label}`)
    expect(screen.getByRole('button', { name: `Descartar: ${label}` })).toBeTruthy()
  })
})

describe('data da despesa', () => {
  async function openForm(renderApp: () => unknown) {
    renderApp()
    await screen.findByText('Curitiba')
    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    fireEvent.press(await screen.findByText('Transporte'))
    fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '4500')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(false))
  }

  const tomorrow = () => {
    const date = new Date()
    date.setDate(date.getDate() + 1)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }

  it('o seletor nativo não deixa passar de hoje e a validação recusa data futura mesmo assim', async () => {
    const { network, renderApp } = setup()
    await openForm(renderApp)

    fireEvent.press(screen.getByLabelText('Data da despesa'))
    const picker = screen.getByTestId('datetimepicker')
    expect(picker.props.maximumDate).toEqual(new Date(Number(localToday().slice(0, 4)), Number(localToday().slice(5, 7)) - 1, Number(localToday().slice(8, 10)), 12))
    fireEvent(picker, 'onChange', { type: 'set' }, new Date(`${tomorrow()}T12:00:00`))
    press('Salvar despesa')

    expect(await screen.findByText('A data da despesa não pode ser futura.')).toBeTruthy()
    expect(network.expenses.create).not.toHaveBeenCalled()
  })

  it('a data escolhida no seletor é a enviada', async () => {
    const { network, renderApp } = setup()
    network.trips.list.mockResolvedValue([{ ...curitiba, start_date: '2026-01-01' }])
    await openForm(renderApp)

    pickDate('Data da despesa', '2026-10-21')
    press('Salvar despesa')

    await waitFor(() => expect(network.expenses.create).toHaveBeenCalledWith(expect.objectContaining({ expenseDate: '2026-10-21' })))
  })

  it('mostra a data escolhida no formato brasileiro', async () => {
    const { network, renderApp } = setup()
    network.trips.list.mockResolvedValue([{ ...curitiba, start_date: '2026-01-01' }])
    await openForm(renderApp)

    pickDate('Data da despesa', '2026-10-21')

    expect(within(screen.getByLabelText('Data da despesa')).getByText('21/10/2026')).toBeTruthy()
  })
})

describe('nota duplicada (409) e data no futuro (422)', () => {
  const label = `despesa de ${money('45.00')} em Curitiba`
  const queueFailed = async (error: Error) => {
    const ctx = setup()
    ctx.network.expenses.create.mockRejectedValueOnce(error)
    await ctx.queue.enqueueExpense(owner, {
      tripId: 'trip-1', tripLabel: 'Curitiba', categoryId: 'cat-1', categoryName: 'Transporte',
      amount: '45.00', expenseDate: '2026-10-21', idempotencyKey: 'key-1', receipt: photo,
    })
    await ctx.queue.flush(owner)
    return ctx
  }

  it('ao registrar, a nota duplicada mostra mensagem própria com o que fazer, e nada vai para a fila', async () => {
    const { queue, network, renderApp } = setup()
    network.expenses.create.mockRejectedValue(new DuplicateReceiptError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    await fillExpenseAndSave()

    expect(await screen.findByText('Esta nota fiscal já foi usada em outra despesa da empresa. Volte, escolha outra foto ou continue sem nota.')).toBeTruthy()
    expect(await pending(queue)).toEqual([])
  })

  it('ao registrar, a data no futuro mostra mensagem própria e nada vai para a fila', async () => {
    const { queue, network, renderApp } = setup()
    network.expenses.create.mockRejectedValue(new FutureExpenseDateError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    await fillExpenseAndSave()

    expect(await screen.findByText(/não pode estar no futuro \(o servidor usa o dia de Brasília\)/)).toBeTruthy()
    expect(await pending(queue)).toEqual([])
  })

  it('na fila, a nota duplicada tem rótulo próprio, pede outra foto e não oferece "Tentar novamente"', async () => {
    const { renderApp } = await queueFailed(new DuplicateReceiptError())
    renderApp()

    expect(await screen.findByText('Nota fiscal repetida')).toBeTruthy()
    expect(screen.getByText(/Não foi enviada: Esta nota fiscal já foi usada em outra despesa da empresa\./)).toBeTruthy()
    expect(screen.getByText(/Descarte esta despesa e registre-a de novo com outra foto/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: `Tentar novamente: ${label}` })).toBeNull()
    expect(screen.getByRole('button', { name: `Descartar: ${label}` })).toBeTruthy()
  })

  it('na fila, a data no futuro tem rótulo próprio e continua podendo ser reenviada', async () => {
    const { network, renderApp } = await queueFailed(new FutureExpenseDateError())
    renderApp()

    expect(await screen.findByText('Data da despesa no futuro')).toBeTruthy()
    expect(screen.getByText(/Tente de novo quando essa data chegar ou descarte a despesa/)).toBeTruthy()

    press(`Tentar novamente: ${label}`)

    await waitFor(() => expect(network.expenses.create).toHaveBeenCalledTimes(2))
    await pendingCardGone()
  })
})

describe('useQueueDrained', () => {
  const item = (localId: string): PendingExpense => ({
    kind: 'expense', localId, owner, tripId: 'trip-1', tripLabel: 'Curitiba', categoryId: 'cat-1', categoryName: 'Transporte',
    amount: '1.00', expenseDate: '2026-10-21', idempotencyKey: localId, createdAt: '2026-10-21T00:00:00Z', attempts: 0, status: 'pending',
  })

  const mount = (items: PendingExpense[], onDrained: () => void) =>
    renderHook<void, { items: PendingExpense[] }>(({ items: current }) => useQueueDrained(current, onDrained), { initialProps: { items } })

  it('avisa quando um item sai, mesmo que outro tenha entrado e o tamanho da fila seja o mesmo', () => {
    const onDrained = jest.fn()
    const { rerender } = mount([item('a')], onDrained)
    expect(onDrained).not.toHaveBeenCalled()

    rerender({ items: [item('b')] })

    expect(onDrained).toHaveBeenCalledTimes(1)
  })

  it('não avisa quando só entram itens ou quando a lista muda de identidade com os mesmos itens', () => {
    const onDrained = jest.fn()
    const { rerender } = mount([item('a')], onDrained)

    rerender({ items: [item('a'), item('b')] })
    rerender({ items: [item('a'), item('b')] })

    expect(onDrained).not.toHaveBeenCalled()
  })

  it('avisa quando a fila esvazia', () => {
    const onDrained = jest.fn()
    const { rerender } = mount([item('a'), item('b')], onDrained)

    rerender({ items: [item('a')] })
    rerender({ items: [] })

    expect(onDrained).toHaveBeenCalledTimes(2)
  })
})

describe('carga das viagens fora de ordem', () => {
  it('a resposta lenta da abertura da tela não sobrescreve a lista recarregada quando a fila esvazia', async () => {
    const { queue, network, renderApp } = setup()
    const natal: TripSummary = { id: 'trip-old', origin_city: 'Natal', start_date: '2026-10-01', status: 'aberta' }
    const recife: TripSummary = { id: 'trip-new', origin_city: 'Recife', start_date: '2026-12-01', status: 'aberta' }
    let finishOpening!: (trips: TripSummary[]) => void
    network.trips.list
      .mockReturnValueOnce(new Promise<TripSummary[]>((resolve) => { finishOpening = resolve }))
      .mockResolvedValue([recife])
    network.trips.get.mockResolvedValue({ ...recife, expenses: [], totals_by_category: [], total: '0.00' })
    const queued = await queue.enqueueExpense(owner, {
      tripId: 'trip-old', tripLabel: 'Natal', categoryId: 'cat-1', categoryName: 'Transporte',
      amount: '45.00', expenseDate: '2026-10-21', idempotencyKey: 'key-1',
    })
    renderApp()
    await screen.findByText('Pendências de envio (1)')

    // A fila esvazia enquanto a primeira carga ainda não respondeu: a recarga traz a lista nova.
    await act(async () => { await queue.discard(owner, queued.localId) })
    expect(await screen.findByText('Recife')).toBeTruthy()

    // Só então a carga antiga termina; ela não pode desfazer a lista nova.
    await act(async () => { finishOpening([natal]) })
    expect(screen.getByText('Recife')).toBeTruthy()
    expect(screen.queryByText('Natal')).toBeNull()
  })
})

// Regressão do achado A3 (Expo web: "Não foi possível conectar ao Credly" na tela, sem fila): o erro
// chega à UI com a mensagem certa mas vindo de outra avaliação do módulo `auth/errors`, e o
// `instanceof` das telas dizia que não era falta de conexão. As telas decidem pelo `code`.
describe('erros vindos de outra cópia do módulo de erros', () => {
  const foreign = loadForeignErrors()

  it('despesa sem rede vai para a fila e mostra a confirmação, não o erro na tela', async () => {
    const { queue, network, renderApp } = setup()
    network.expenses.create.mockRejectedValue(new foreign.ApiUnavailableError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    await fillExpenseAndSave()

    expect(await screen.findByText('Despesa salva no aparelho')).toBeTruthy()
    expect(screen.queryByText(/Não foi possível conectar ao Credly/)).toBeNull()
    const [item] = await pending(queue) as PendingExpense[]
    expect(item).toMatchObject({ kind: 'expense', tripId: 'trip-1', amount: '45.00', status: 'pending' })
    expect(item!.idempotencyKey).toBe(network.expenses.create.mock.calls[0]![0].idempotencyKey)
  })

  it('viagem sem rede vai para a fila e aparece como aguardando envio', async () => {
    const { queue, network, renderApp } = setup()
    network.trips.create.mockRejectedValue(new foreign.ApiUnavailableError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Nova viagem')
    fireEvent.changeText(await screen.findByPlaceholderText('Ex.: Curitiba'), 'Recife')
    pickDate('Data de início', '2026-12-01')
    press('Abrir viagem')

    expect(await screen.findByText('Viagem salva no aparelho')).toBeTruthy()
    expect(await pending(queue)).toEqual([expect.objectContaining({ kind: 'trip', originCity: 'Recife', status: 'pending' })])
  })

  it('lista de viagens e categorias caem na cópia salva quando a falha é de conexão', async () => {
    const { network, renderApp } = setup()
    await offlineReferenceCache.saveTrips(owner, [curitiba])
    await offlineReferenceCache.saveCategories(owner, [{ id: 'cat-9', name: 'Hospedagem', active: true }])
    network.trips.list.mockRejectedValue(new foreign.ApiUnavailableError())
    network.expenses.listCategories.mockRejectedValue(new foreign.ApiUnavailableError())
    renderApp()

    expect(await screen.findByText(/Sem conexão: estas são as viagens salvas neste aparelho/)).toBeTruthy()
    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    expect(await screen.findByText('Hospedagem')).toBeTruthy()
    expect(screen.getByText('Sem conexão: categorias salvas neste aparelho.')).toBeTruthy()
  })

  it('sem rede no envio da nota oferece guardar a foto no aparelho', async () => {
    const { network, renderApp } = setup()
    network.receipts.upload.mockRejectedValue(new foreign.ApiUnavailableError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    press('Abrir câmera')
    fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))

    expect(await screen.findByText(/Sem conexão. A nota pode ficar guardada/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Guardar nota no aparelho e continuar' })).toBeTruthy()
  })

  it('foto recusada na confirmação tira a prévia e não oferece guardar a mesma foto', async () => {
    const { network, renderApp } = setup()
    network.receipts.upload.mockRejectedValueOnce(new foreign.InvalidReceiptError('formato'))
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    press('Abrir câmera')
    fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))

    expect(await screen.findByText(/Tire ou escolha outra foto/)).toBeTruthy()
    await waitFor(() => { if (screen.queryByLabelText('Prévia da nota fiscal')) throw new Error('A prévia da foto recusada continua na tela.') })
    expect(screen.queryByRole('button', { name: 'Guardar nota no aparelho e continuar' })).toBeNull()
  })

  it('nota duplicada ao registrar mostra a orientação, e nada vai para a fila', async () => {
    const { queue, network, renderApp } = setup()
    network.expenses.create.mockRejectedValue(new foreign.DuplicateReceiptError())
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    await fillExpenseAndSave()

    expect(await screen.findByText('Esta nota fiscal já foi usada em outra despesa da empresa. Volte, escolha outra foto ou continue sem nota.')).toBeTruthy()
    expect(await pending(queue)).toEqual([])
  })

  it('erro de rede com ApiError comum da outra cópia (503) continua sendo erro na tela, sem fila', async () => {
    const { queue, network, renderApp } = setup()
    network.expenses.create.mockRejectedValue(new foreign.ApiError('O serviço está temporariamente indisponível.', 503))
    renderApp()
    await screen.findByText('Curitiba')

    press('Registrar despesa em Curitiba')
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    await fillExpenseAndSave()

    expect(await screen.findByText('O serviço está temporariamente indisponível.')).toBeTruthy()
    expect(await pending(queue)).toEqual([])
  })
})
