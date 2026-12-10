import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native'
import { pickDate } from '../test/date'
import type { AuthUser } from '../auth/types'
import { ApiError, FutureExpenseDateError } from '../auth/errors'
import { MobileWorkspace, type TravelServices } from './MobileWorkspace'
import type { ExpenseOcr } from './ocr-service'
import type { TripDetail, TripExpenseItem, TripSummary } from './trip-service'

const user: AuthUser = {
  id: 'user-1',
  name: 'Colaborador Teste',
  email: 'colaborador@credly.com',
  role: 'colaborador',
  tenantId: 'tenant-1',
  tenantName: 'Empresa Teste',
}

const trip: TripSummary = { id: 'trip-1', origin_city: 'Curitiba', start_date: '2026-10-20', status: 'aberta' }

function expense(id: string, overrides: Partial<TripExpenseItem>): TripExpenseItem {
  return {
    id,
    trip_id: 'trip-1',
    category_id: 'cat-2',
    amount: '75.50',
    expense_date: '2026-10-21',
    status: 'registrada',
    policy_status: 'conforme',
    policy_reasons: [],
    ocr_status: null,
    ...overrides,
  }
}

function detail(expenses: TripExpenseItem[], status: TripSummary['status'] = 'aberta'): TripDetail {
  return { ...trip, status, expenses, totals_by_category: [], total: '0.00' }
}

const reviewOcr: ExpenseOcr = {
  expenseId: 'exp-rev',
  amount: '75.50',
  categoryId: 'cat-2',
  expenseDate: '2026-10-21',
  status: 'revisar',
  ocrStatus: 'concluido',
  extraction: { amount: '120.00', categoryId: 'cat-1', expenseDate: '2026-10-22', confidence: 0.45 },
}

const categories = [
  { id: 'cat-1', name: 'Alimentação', active: true },
  { id: 'cat-2', name: 'Hospedagem', active: true },
]

function makeServices(overrides: Partial<TravelServices> = {}): TravelServices {
  return {
    trips: {
      list: jest.fn().mockResolvedValue([trip]),
      create: jest.fn(),
      get: jest.fn().mockResolvedValue(detail([
        expense('exp-proc', { ocr_status: 'processando' }),
        expense('exp-ok', { status: 'validado', ocr_status: 'concluido' }),
        expense('exp-rev', { status: 'revisar', ocr_status: 'concluido' }),
      ])),
      close: jest.fn(),
      reopen: jest.fn(),
    },
    expenses: {
      listCategories: jest.fn().mockResolvedValue(categories),
      create: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    },
    media: {
      capture: jest.fn(),
      chooseFromGallery: jest.fn().mockResolvedValue({ kind: 'ready', receipt: { uri: 'file:///r.jpg', contentType: 'image/jpeg', sizeBytes: 500 } }),
    },
    receipts: {
      upload: jest.fn().mockResolvedValue('tenant-1/receipts/r.jpg'),
      read: jest.fn().mockResolvedValue({ url: 'http://localhost/r.jpg', contentType: 'image/jpeg' }),
    },
    ocr: {
      get: jest.fn().mockResolvedValue(reviewOcr),
      correct: jest.fn().mockResolvedValue({
        id: 'exp-rev', amount: '120.00', categoryId: 'cat-1', expenseDate: '2026-10-22',
        status: 'validado', policyStatus: null, policyReasons: [],
      }),
    },
    ...overrides,
  }
}

// Polling rápido para os testes não dependerem de timers falsos.
const fastPolling = { intervalMs: 5, maxAttempts: 5 }

async function openDetail(services: TravelServices, polling = { intervalMs: 60_000, maxAttempts: 0 }) {
  render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} polling={polling} />)
  await screen.findByText('Curitiba')
  fireEvent.press(screen.getByRole('button', { name: 'Ver detalhes e despesas' }))
  await screen.findByText('Resumo financeiro')
}

describe('S5-05 · status da nota e confirmação/edição no app', () => {
  it('mostra processando, validado e revisar no detalhe; só revisar oferece correção', async () => {
    await openDetail(makeServices())

    expect(screen.getByLabelText('Status da nota: Processando')).toBeTruthy()
    expect(screen.getByLabelText('Status da nota: Validado')).toBeTruthy()
    expect(screen.getByLabelText('Status da nota: Revisar')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Conferir dados da nota' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Atualizar status das notas' })).toBeTruthy()
  })

  it('recarrega a viagem sozinho enquanto alguma nota está em leitura', async () => {
    const get = jest.fn()
      .mockResolvedValueOnce(detail([expense('exp-proc', { ocr_status: 'processando' })]))
      .mockResolvedValue(detail([expense('exp-proc', { status: 'validado', ocr_status: 'concluido' })]))
    await openDetail(makeServices({ trips: { ...makeServices().trips, get } }), fastPolling)

    expect(await screen.findByLabelText('Status da nota: Validado')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Atualizar status das notas' })).toBeNull()
  })

  it('não oferece correção em viagem encerrada', async () => {
    const services = makeServices()
    ;(services.trips.get as jest.Mock).mockResolvedValue(detail([
      expense('exp-rev', { status: 'revisar', ocr_status: 'concluido' }),
    ], 'encerrada'))
    await openDetail(services)

    expect(screen.getByLabelText('Status da nota: Revisar')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Conferir dados da nota' })).toBeNull()
  })

  it('compara leitura e digitação, pré-preenche com a nota e confirma via PATCH', async () => {
    const services = makeServices()
    await openDetail(services)
    // 1 (total no cartão da lista de viagens) + 1 (abrir o detalhe).
    expect(services.trips.get).toHaveBeenCalledTimes(2)
    fireEvent.press(screen.getByRole('button', { name: 'Conferir dados da nota' }))

    expect(await screen.findByText('O que lemos na nota')).toBeTruthy()
    // Abrir a conferência não recarrega a viagem nem repete a leitura do OCR.
    expect(services.trips.get).toHaveBeenCalledTimes(2)
    expect(services.ocr.get).toHaveBeenCalledTimes(1)
    expect(services.ocr.get).toHaveBeenCalledWith('exp-rev')
    expect(screen.getByText('Confiança da leitura: 45%')).toBeTruthy()
    expect(screen.getByText(/Nota: Alimentação • Digitado: Hospedagem/)).toBeTruthy()
    expect(within(screen.getByLabelText('Data confirmada')).getByText('22/10/2026')).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Alimentação' }).props.accessibilityState.checked).toBe(true)

    fireEvent.press(screen.getByRole('button', { name: 'Confirmar dados' }))

    await waitFor(() => expect(services.ocr.correct).toHaveBeenCalledWith('exp-rev', {
      amount: '120.00', categoryId: 'cat-1', expenseDate: '2026-10-22',
    }))
    expect(await screen.findByText('Dados confirmados')).toBeTruthy()
    expect(screen.getByLabelText('Status da nota: Validado')).toBeTruthy()
    expect(screen.getByText(/política da empresa será reavaliada/)).toBeTruthy()

    fireEvent.press(screen.getByRole('button', { name: 'Voltar para a viagem' }))
    expect(await screen.findByText('Resumo financeiro')).toBeTruthy()
    // Voltar da conferência recarrega a viagem uma vez: 2 anteriores + 1.
    expect(services.trips.get).toHaveBeenCalledTimes(3)
  })

  it('permite voltar ao que o colaborador digitou e editar antes de confirmar', async () => {
    const services = makeServices()
    await openDetail(services)
    fireEvent.press(screen.getByRole('button', { name: 'Conferir dados da nota' }))
    await screen.findByText('O que lemos na nota')

    fireEvent.press(screen.getByRole('button', { name: 'Usar o que eu digitei' }))
    expect(within(screen.getByLabelText('Data confirmada')).getByText('21/10/2026')).toBeTruthy()
    fireEvent.changeText(screen.getByLabelText('Valor confirmado'), 'R$ 80,00')
    fireEvent.press(screen.getByRole('button', { name: 'Confirmar dados' }))

    await waitFor(() => expect(services.ocr.correct).toHaveBeenCalledWith('exp-rev', {
      amount: '80.00', categoryId: 'cat-2', expenseDate: '2026-10-21',
    }))
  })

  it('bloqueia data anterior ao início da viagem sem chamar a API', async () => {
    const services = makeServices()
    await openDetail(services)
    fireEvent.press(screen.getByRole('button', { name: 'Conferir dados da nota' }))
    await screen.findByText('O que lemos na nota')

    pickDate('Data confirmada', '2026-10-19')
    fireEvent.press(screen.getByRole('button', { name: 'Confirmar dados' }))

    expect(await screen.findByText(/anterior ao início da viagem \(2026-10-20\)/)).toBeTruthy()
    expect(services.ocr.correct).not.toHaveBeenCalled()
  })

  it('mostra o motivo do servidor quando a despesa saiu de revisão (409)', async () => {
    const services = makeServices()
    ;(services.ocr.correct as jest.Mock).mockRejectedValue(new ApiError('Despesa não está em revisão', 409))
    await openDetail(services)
    fireEvent.press(screen.getByRole('button', { name: 'Conferir dados da nota' }))
    await screen.findByText('O que lemos na nota')

    fireEvent.press(screen.getByRole('button', { name: 'Confirmar dados' }))
    expect(await screen.findByText('Despesa não está em revisão')).toBeTruthy()
  })

  it('não abre formulário quando a despesa já não está em revisão', async () => {
    const services = makeServices()
    ;(services.ocr.get as jest.Mock).mockResolvedValue({ ...reviewOcr, status: 'validado' })
    await openDetail(services)
    fireEvent.press(screen.getByRole('button', { name: 'Conferir dados da nota' }))

    expect(await screen.findByText(/não está em revisão/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirmar dados' })).toBeNull()
  })

  it('após salvar com nota, acompanha processando → revisar e leva à correção', async () => {
    const services = makeServices()
    ;(services.expenses.create as jest.Mock).mockResolvedValue({
      id: 'exp-rev', policyStatus: 'conforme', policyReasons: [], ocrStatus: 'pendente', status: 'registrada',
    })
    let finishReading: (value: ExpenseOcr) => void = () => undefined
    ;(services.ocr.get as jest.Mock)
      .mockResolvedValueOnce({ ...reviewOcr, status: 'registrada', ocrStatus: 'processando', extraction: null })
      .mockReturnValueOnce(new Promise<ExpenseOcr>((resolve) => { finishReading = resolve }))
      .mockResolvedValue(reviewOcr)
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} polling={fastPolling} />)

    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Registrar despesa em Curitiba' }))
    fireEvent.press(await screen.findByRole('button', { name: 'Escolher da galeria' }))
    fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar para despesa' }))
    fireEvent.press((await screen.findAllByRole('radio'))[0])
    fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '7550')
    fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))

    expect(await screen.findByText('Despesa registrada')).toBeTruthy()
    expect(screen.getByLabelText('Status da nota: Processando')).toBeTruthy()
    await waitFor(() => expect(services.ocr.get).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('Status da nota: Processando')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Conferir dados da nota' })).toBeNull()

    await act(async () => { finishReading(reviewOcr) })
    expect(await screen.findByLabelText('Status da nota: Revisar')).toBeTruthy()

    fireEvent.press(screen.getByRole('button', { name: 'Conferir dados da nota' }))
    expect(await screen.findByText('O que lemos na nota')).toBeTruthy()
  })

  it('para de consultar após o limite e mantém o botão de atualizar', async () => {
    const services = makeServices()
    ;(services.expenses.create as jest.Mock).mockResolvedValue({
      id: 'exp-rev', policyStatus: 'conforme', policyReasons: [], ocrStatus: 'pendente', status: 'registrada',
    })
    ;(services.ocr.get as jest.Mock).mockResolvedValue({ ...reviewOcr, status: 'registrada', ocrStatus: 'processando' })
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} polling={{ intervalMs: 5, maxAttempts: 2 }} />)

    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Registrar despesa em Curitiba' }))
    fireEvent.press(await screen.findByRole('button', { name: 'Continuar sem nota' }))
    fireEvent.press((await screen.findAllByRole('radio'))[0])
    fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '1000')
    fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))

    expect(await screen.findByText(/demorando mais que o normal/)).toBeTruthy()
    expect(services.ocr.get).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Atualizar status' })).toBeTruthy()
  })
})

describe('revisao_aprovador · correção do colaborador aguardando o aprovador', () => {
  it('mostra rótulo e orientação próprios no detalhe, sem oferecer nova correção nem cair em "Nota lida"', async () => {
    const services = makeServices()
    ;(services.trips.get as jest.Mock).mockResolvedValue(detail([
      expense('exp-ap', { status: 'revisao_aprovador', ocr_status: 'concluido' }),
    ]))
    await openDetail(services)

    expect(screen.getByLabelText('Status da nota: Em análise do aprovador')).toBeTruthy()
    expect(screen.getByText(/Ela fica aguardando a conferência do aprovador/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Conferir dados da nota' })).toBeNull()
    expect(screen.queryByLabelText('Status da nota: Nota lida')).toBeNull()
  })

  it('depois de corrigir diz que a correção foi para o aprovador, e não que a despesa foi validada', async () => {
    const services = makeServices()
    ;(services.ocr.correct as jest.Mock).mockResolvedValue({
      id: 'exp-rev', amount: '120.00', categoryId: 'cat-1', expenseDate: '2026-10-22',
      status: 'revisao_aprovador', policyStatus: 'conforme', policyReasons: [],
    })
    await openDetail(services)
    fireEvent.press(screen.getByRole('button', { name: 'Conferir dados da nota' }))
    await screen.findByText('O que lemos na nota')

    fireEvent.press(screen.getByRole('button', { name: 'Confirmar dados' }))

    expect(await screen.findByText('Correção enviada')).toBeTruthy()
    expect(screen.getByLabelText('Status da nota: Em análise do aprovador')).toBeTruthy()
    expect(screen.getByText(/enviada para a conferência do aprovador/)).toBeTruthy()
    expect(screen.queryByText(/marcada como validada/)).toBeNull()
    expect(screen.queryByText('Dados confirmados')).toBeNull()
  })

  it('a conferência reaberta numa despesa em análise do aprovador mostra o estado e não permite editar', async () => {
    const services = makeServices()
    ;(services.ocr.get as jest.Mock).mockResolvedValue({ ...reviewOcr, status: 'revisao_aprovador' })
    await openDetail(services)
    fireEvent.press(screen.getByRole('button', { name: 'Conferir dados da nota' }))

    expect(await screen.findByText('O que lemos na nota')).toBeTruthy()
    expect(screen.getByLabelText('Status da nota: Em análise do aprovador')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirmar dados' })).toBeNull()
  })
})

describe('422 de data no futuro na correção', () => {
  it('mostra a mensagem própria e não vira "erro genérico"', async () => {
    const services = makeServices()
    ;(services.ocr.correct as jest.Mock).mockRejectedValue(new FutureExpenseDateError())
    await openDetail(services)
    fireEvent.press(screen.getByRole('button', { name: 'Conferir dados da nota' }))
    await screen.findByText('O que lemos na nota')

    fireEvent.press(screen.getByRole('button', { name: 'Confirmar dados' }))

    expect(await screen.findByText(/não pode estar no futuro \(o servidor usa o dia de Brasília\)/)).toBeTruthy()
  })
})
