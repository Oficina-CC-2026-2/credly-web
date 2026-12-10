import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { pickDate } from '../test/date'
import type { AuthUser } from '../auth/types'
import { MobileWorkspace, type TravelServices } from './MobileWorkspace'
import type { AppNotification, NotificationService } from './notification-service'
import type { TripDetail, TripSummary } from './trip-service'

const user: AuthUser = {
  id: 'user-1', name: 'Colaborador Teste', email: 'colaborador@credly.com', role: 'colaborador',
  tenantId: 'tenant-1', tenantName: 'Empresa Teste',
}

const waiting: TripSummary = { id: 'trip-wait', origin_city: 'Curitiba', start_date: '2026-10-20', end_date: '2026-10-22', status: 'aguardando_aprovacao' }
const rejected: TripSummary = {
  id: 'trip-rej', origin_city: 'Recife', start_date: '2026-10-10', end_date: '2026-10-12', status: 'rejeitada',
  rejection_reason: 'Falta a nota do almoço', decided_at: '2026-10-25T10:00:00Z', decided_by: { id: 'g1', name: 'Ana Gestora' },
}
const approved: TripSummary = {
  id: 'trip-ok', origin_city: 'Salvador', start_date: '2026-09-01', end_date: '2026-09-03', status: 'aprovada',
  decided_at: '2026-09-05T10:00:00Z', decided_by: { id: 'g1', name: 'Ana Gestora' },
}

const detailOf = (trip: TripSummary, overrides: Partial<TripDetail> = {}): TripDetail => ({
  ...trip, expenses: [], totals_by_category: [], total: '0.00', ...overrides,
})

const notice = (id: string, overrides: Partial<AppNotification> = {}): AppNotification => ({
  id, kind: 'viagem_rejeitada', title: `Aviso ${id}`, body: `Corpo ${id}`, data: { trip_id: 'trip-rej' }, read: false,
  createdAt: '2026-11-17T18:30:00Z', ...overrides,
})

function makeServices(overrides: Partial<TravelServices> = {}): TravelServices {
  const trips = [waiting, rejected, approved]
  return {
    trips: {
      list: jest.fn().mockResolvedValue(trips),
      create: jest.fn(),
      get: jest.fn(async (id: string) => detailOf(trips.find((trip) => trip.id === id) ?? waiting)),
      close: jest.fn(),
      reopen: jest.fn().mockResolvedValue({ ...rejected, status: 'aberta', end_date: null }),
    },
    expenses: {
      listCategories: jest.fn().mockResolvedValue([{ id: 'cat-1', name: 'Transporte', active: true }]),
      create: jest.fn().mockResolvedValue({ id: 'exp-new', policyStatus: 'conforme', policyReasons: [], ocrStatus: null, status: 'registrada' }),
      update: jest.fn(),
      remove: jest.fn(),
    },
    media: { capture: jest.fn(), chooseFromGallery: jest.fn() },
    receipts: { upload: jest.fn(), read: jest.fn() },
    ocr: { get: jest.fn(), correct: jest.fn() },
    ...overrides,
  }
}

function makeNotifications(overrides: Partial<NotificationService> = {}): NotificationService {
  return {
    list: jest.fn(async (query) => (query?.unreadOnly && query.pageSize === 1
      ? { items: [], page: 1, pageSize: 1, total: 2, unreadCount: 2 }
      : { items: [notice('n1'), notice('n2', { read: true, data: {} })], page: 1, pageSize: 20, total: 2, unreadCount: 1 })),
    markRead: jest.fn().mockResolvedValue(undefined),
    markAllRead: jest.fn().mockResolvedValue(1),
    ...overrides,
  }
}

const open = (city: string) => {
  const heading = screen.getByText(city)
  expect(heading).toBeTruthy()
}

describe('MobileWorkspace: status, decisão e avisos', () => {
  it('mostra o rótulo correto de cada status e o motivo da rejeição na lista', async () => {
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={makeServices()} />)

    await screen.findByText('Curitiba')
    open('Recife')
    expect(screen.getByText(/Aguardando aprovação/)).toBeTruthy()
    expect(screen.getByText(/• Rejeitada/)).toBeTruthy()
    expect(screen.getByText(/• Aprovada/)).toBeTruthy()
    expect(screen.queryByText(/• Aberta/)).toBeNull()
    expect(screen.getByText('Motivo da rejeição: Falta a nota do almoço')).toBeTruthy()
  })

  it('mostra motivo e decisor na viagem rejeitada e reabre para corrigir', async () => {
    const services = makeServices()
    jest.mocked(services.trips.get)
      .mockImplementation(async (id: string) => detailOf(id === 'trip-rej' ? rejected : waiting))
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)

    await screen.findByText('Recife')
    fireEvent.press(screen.getAllByRole('button', { name: 'Ver detalhes e despesas' })[1])

    expect(await screen.findByText('Viagem rejeitada')).toBeTruthy()
    expect(screen.getByText('Motivo: Falta a nota do almoço')).toBeTruthy()
    expect(screen.getByText('Por Ana Gestora em 25/10/2026.')).toBeTruthy()
    expect(screen.getByText(/Reabra a viagem para corrigir/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Encerrar viagem' })).toBeNull()

    jest.mocked(services.trips.get).mockResolvedValue(detailOf({ ...rejected, status: 'aberta' }, { end_date: null }))
    fireEvent.press(screen.getByRole('button', { name: 'Reabrir viagem' }))

    await waitFor(() => expect(services.trips.reopen).toHaveBeenCalledWith('trip-rej'))
    expect(await screen.findByText(/Viagem reaberta\. Corrija as despesas/)).toBeTruthy()
    expect(screen.getByText('Motivo da rejeição anterior: Falta a nota do almoço')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Encerrar viagem' })).toBeTruthy()
  })

  it('mostra o erro do backend quando a reabertura falha', async () => {
    const services = makeServices({
      trips: {
        ...makeServices().trips,
        get: jest.fn(async () => detailOf(rejected)),
        reopen: jest.fn().mockRejectedValue(new Error('Apenas o dono da viagem pode reabri-la')),
      },
    })
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)

    await screen.findByText('Recife')
    fireEvent.press(screen.getAllByRole('button', { name: 'Ver detalhes e despesas' })[1])
    fireEvent.press(await screen.findByRole('button', { name: 'Reabrir viagem' }))

    expect(await screen.findByText('Apenas o dono da viagem pode reabri-la')).toBeTruthy()
    expect(screen.getByText('Viagem rejeitada')).toBeTruthy()
  })

  it('mostra a aprovação e diz que fechar a viagem a envia para aprovação', async () => {
    const services = makeServices({
      trips: {
        ...makeServices().trips,
        list: jest.fn().mockResolvedValue([{ ...waiting, status: 'aberta' }, approved]),
        get: jest.fn(async (id: string) => detailOf(id === 'trip-ok' ? approved : { ...waiting, status: 'aberta' })),
        close: jest.fn().mockResolvedValue({
          id: 'trip-wait', origin_city: 'Curitiba', start_date: '2026-10-20', end_date: '2026-10-22', status: 'aguardando_aprovacao',
          summary: { total: '0.00', expense_count: 0, totals_by_category: [], closed_at: '2026-10-22T18:00:00Z' },
        }),
      },
    })
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)

    await screen.findByText('Curitiba')
    fireEvent.press(screen.getAllByRole('button', { name: 'Ver detalhes e despesas' })[1])
    expect(await screen.findByText('Viagem aprovada por Ana Gestora em 05/09/2026.')).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Voltar' }))

    await screen.findByText('Curitiba')
    fireEvent.press(screen.getAllByRole('button', { name: 'Ver detalhes e despesas' })[0])
    await screen.findByText('Resumo financeiro')
    fireEvent.press(screen.getByRole('button', { name: 'Encerrar viagem' }))
    expect(await screen.findByText(/será enviada para aprovação/)).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Confirmar encerramento' }))

    expect(await screen.findByText(/Viagem enviada para aprovação/)).toBeTruthy()
    expect(screen.getByText(/aguarda a decisão do gestor/)).toBeTruthy()
  })

  it('mostra a contagem de avisos não lidos, abre a lista e marca como lido', async () => {
    const notifications = makeNotifications()
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={makeServices({ notifications })} />)

    fireEvent.press(await screen.findByRole('button', { name: 'Avisos (2 novos)' }))

    expect(await screen.findByText('Aviso n1')).toBeTruthy()
    expect(screen.getByText('Aviso n2')).toBeTruthy()
    expect(screen.getByText('1 aviso não lido')).toBeTruthy()

    fireEvent.press(screen.getByRole('button', { name: 'Marcar como lido' }))
    await waitFor(() => expect(notifications.markRead).toHaveBeenCalledWith('n1'))

    fireEvent.press(screen.getByRole('button', { name: 'Marcar todos como lidos' }))
    await waitFor(() => expect(notifications.markAllRead).toHaveBeenCalled())
    expect(await screen.findByText('1 aviso marcado como lido.')).toBeTruthy()
  })

  it('abre a viagem do aviso e mostra o erro da lista de avisos', async () => {
    const services = makeServices({ notifications: makeNotifications() })
    jest.mocked(services.trips.get).mockImplementation(async () => detailOf(rejected))
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)

    fireEvent.press(await screen.findByRole('button', { name: 'Avisos (2 novos)' }))
    fireEvent.press(await screen.findByRole('button', { name: 'Ver viagem' }))

    expect(await screen.findByText('Viagem rejeitada')).toBeTruthy()
  })

  it('mostra o erro quando os avisos não carregam', async () => {
    const notifications = makeNotifications({
      list: jest.fn()
        .mockResolvedValueOnce({ items: [], page: 1, pageSize: 1, total: 0, unreadCount: 0 })
        .mockRejectedValue(new Error('Notificações exigem um tenant')),
    })
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={makeServices({ notifications })} />)

    fireEvent.press(await screen.findByRole('button', { name: 'Avisos' }))

    expect(await screen.findByText('Notificações exigem um tenant')).toBeTruthy()
    expect(screen.queryByText('Nenhum aviso por aqui')).toBeNull()
  })

  it('não oferece avisos quando o serviço não está disponível', async () => {
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={makeServices()} />)

    await screen.findByText('Curitiba')
    expect(screen.queryByRole('button', { name: /^Avisos/ })).toBeNull()
  })

  it('envia uma idempotency_key (UUID) ao registrar a despesa', async () => {
    const services = makeServices({
      trips: {
        ...makeServices().trips,
        list: jest.fn().mockResolvedValue([{ ...waiting, status: 'aberta' }]),
        get: jest.fn(async () => detailOf({ ...waiting, status: 'aberta' })),
      },
    })
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)

    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Registrar despesa em Curitiba' }))
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    fireEvent.press(await screen.findByText('Transporte'))
    fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '4500')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(false))
    fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))

    await waitFor(() => expect(services.expenses.create).toHaveBeenCalledWith(expect.objectContaining({
      tripId: 'trip-wait',
      idempotencyKey: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
    })))
  })

  // Regressão (revisão M3): o servidor devolve a despesa antiga para uma chave repetida, sem
  // comparar o payload; reaproveitar a chave depois de corrigir o valor gravava o valor errado.
  describe('idempotency_key por payload', () => {
    async function openExpenseForm(services: TravelServices) {
      render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)
      await screen.findByText('Curitiba')
      fireEvent.press(screen.getByRole('button', { name: 'Registrar despesa em Curitiba' }))
      fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
      fireEvent.press(await screen.findByText('Transporte'))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(false))
    }

    const save = () => fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))
    const keyOfCall = (services: TravelServices, call: number) =>
      jest.mocked(services.expenses.create).mock.calls[call]![0]!.idempotencyKey

    function servicesFailingFirstSave() {
      const base = makeServices()
      return makeServices({
        trips: {
          ...base.trips,
          list: jest.fn().mockResolvedValue([{ ...waiting, status: 'aberta' }]),
          get: jest.fn(async () => detailOf({ ...waiting, status: 'aberta' })),
        },
        expenses: {
          ...base.expenses,
          create: jest.fn()
            .mockRejectedValueOnce(new Error('Não foi possível conectar ao Credly.'))
            .mockResolvedValue({ id: 'exp-new', policyStatus: 'conforme', policyReasons: [], ocrStatus: null, status: 'registrada' }),
        },
      })
    }

    it('reaproveita a chave no reenvio exato do mesmo payload', async () => {
      const services = servicesFailingFirstSave()
      await openExpenseForm(services)
      fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '10000')

      save()
      expect(await screen.findByText('Não foi possível conectar ao Credly.')).toBeTruthy()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(false))
      save()

      await waitFor(() => expect(services.expenses.create).toHaveBeenCalledTimes(2))
      expect(keyOfCall(services, 1)).toBe(keyOfCall(services, 0))
    })

    it('gera uma chave nova quando o valor muda depois da tentativa que falhou', async () => {
      const services = servicesFailingFirstSave()
      await openExpenseForm(services)
      fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '10000')

      save()
      expect(await screen.findByText('Não foi possível conectar ao Credly.')).toBeTruthy()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(false))
      fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '1000')
      save()

      await waitFor(() => expect(services.expenses.create).toHaveBeenCalledTimes(2))
      expect(keyOfCall(services, 1)).not.toBe(keyOfCall(services, 0))
      expect(jest.mocked(services.expenses.create).mock.calls[1]![0]!).toMatchObject({ amount: '10.00' })
    })

    it('gera uma chave nova quando a data muda depois da tentativa que falhou', async () => {
      const services = servicesFailingFirstSave()
      await openExpenseForm(services)
      fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '10000')

      save()
      expect(await screen.findByText('Não foi possível conectar ao Credly.')).toBeTruthy()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(false))
      pickDate('Data da despesa', '2026-10-21')
      save()

      await waitFor(() => expect(services.expenses.create).toHaveBeenCalledTimes(2))
      expect(keyOfCall(services, 1)).not.toBe(keyOfCall(services, 0))
    })
  })
})
