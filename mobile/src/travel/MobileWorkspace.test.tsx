import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import type { AuthUser } from '../auth/types'
import { MobileWorkspace, type TravelServices } from './MobileWorkspace'
import type { TripDetail, TripSummary } from './trip-service'
import { money } from './format'

const user: AuthUser = {
  id: 'user-1',
  name: 'Colaborador Teste',
  email: 'colaborador@credly.com',
  role: 'colaborador',
  tenantId: 'tenant-1',
  tenantName: 'Empresa Teste',
}

const trip1: TripSummary = {
  id: 'trip-1',
  origin_city: 'Curitiba',
  start_date: '2026-10-20',
  status: 'aberta',
}

const tripDetail1: TripDetail = {
  id: 'trip-1',
  origin_city: 'Curitiba',
  start_date: '2026-10-20',
  status: 'aberta',
  expenses: [
    {
      id: 'exp-1',
      trip_id: 'trip-1',
      category_id: 'cat-1',
      amount: '45.00',
      expense_date: '2026-10-21',
      status: 'registrada',
      policy_status: 'conforme',
      policy_reasons: [],
      ocr_status: 'pendente',
    },
    {
      id: 'exp-2',
      trip_id: 'trip-1',
      category_id: 'cat-2',
      amount: '120.00',
      expense_date: '2026-10-21',
      status: 'registrada',
      policy_status: 'alerta',
      policy_reasons: ['Alimentação: R$ 120,00 acima do limite de R$ 80,00'],
      ocr_status: null,
    },
  ],
  totals_by_category: [
    { category_id: 'cat-1', category_name: 'Transporte', total: '45.00', expense_count: 1 },
    { category_id: 'cat-2', category_name: 'Alimentação', total: '120.00', expense_count: 1 },
  ],
  total: '165.00',
}

function makeServices(overrides: Partial<TravelServices> = {}): TravelServices {
  return {
    trips: {
      list: jest.fn().mockResolvedValue([trip1]),
      create: jest.fn().mockResolvedValue({
        id: 'trip-2',
        origin_city: 'Belo Horizonte',
        start_date: '2026-10-25',
        status: 'aberta',
      }),
      get: jest.fn().mockResolvedValue(tripDetail1),
      close: jest.fn().mockResolvedValue({
        id: 'trip-1',
        origin_city: 'Curitiba',
        start_date: '2026-10-20',
        end_date: '2026-10-23',
        status: 'encerrada',
        summary: {
          total: '165.00',
          expense_count: 2,
          totals_by_category: tripDetail1.totals_by_category,
          closed_at: '2026-10-23T18:00:00Z',
        },
      }),
      reopen: jest.fn(),
    },
    expenses: {
      update: jest.fn().mockResolvedValue({ id: 'exp-1', policyStatus: 'alerta', policyReasons: ['Acima do limite.'], ocrStatus: 'pendente' }),
      remove: jest.fn().mockResolvedValue(undefined),
      listCategories: jest.fn().mockResolvedValue([{ id: 'cat-1', name: 'Transporte', active: true }]),
      create: jest.fn().mockResolvedValue({
        id: 'exp-new',
        policyStatus: 'conforme',
        policyReasons: [],
        ocrStatus: null,
      }),
    },
    media: {
      capture: jest.fn().mockResolvedValue({ kind: 'ready', receipt: { uri: 'file:///r.jpg', contentType: 'image/jpeg', sizeBytes: 500 } }),
      chooseFromGallery: jest.fn().mockResolvedValue({ kind: 'ready', receipt: { uri: 'file:///r.jpg', contentType: 'image/jpeg', sizeBytes: 500 } }),
    },
    receipts: {
      read: jest.fn().mockResolvedValue('https://storage.example/receipt'),
      upload: jest.fn().mockResolvedValue('tenant-1/receipts/r.jpg'),
    },
    ocr: {
      get: jest.fn().mockRejectedValue(new Error('OCR não usado neste teste')),
      correct: jest.fn().mockRejectedValue(new Error('OCR não usado neste teste')),
    },
    ...overrides,
  }
}

describe('MobileWorkspace (S4-12 & S4-15)', () => {
  it('renderiza a lista de viagens e o botão de nova viagem (S4-12)', async () => {
    const services = makeServices()
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)

    expect(await screen.findByText('Curitiba')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Nova viagem' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ver detalhes e despesas' })).toBeTruthy()
  })

  it('abre nova viagem com validação e envio para API (S4-12)', async () => {
    const services = makeServices()
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)

    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Nova viagem' }))

    expect(await screen.findByText('Nova viagem')).toBeTruthy()

    // Testar validação de cidade vazia
    fireEvent.changeText(screen.getByPlaceholderText('Ex.: Curitiba'), '   ')
    fireEvent.press(screen.getByRole('button', { name: 'Abrir viagem' }))
    expect(await screen.findByText('Informe a cidade de origem.')).toBeTruthy()

    // Preencher cidade e abrir viagem
    fireEvent.changeText(screen.getByPlaceholderText('Ex.: Curitiba'), 'Belo Horizonte')
    fireEvent.press(screen.getByRole('button', { name: 'Abrir viagem' }))

    await waitFor(() => {
      expect(services.trips.create).toHaveBeenCalledWith(
        expect.objectContaining({
          origin_city: 'Belo Horizonte',
        }),
      )
    })
    await screen.findByText('Curitiba')
    await screen.findByText(`Total parcial: ${money('165.00')}`)
  })

  it('exibe detalhes da viagem, despesas e totais por categoria (S4-15)', async () => {
    const services = makeServices()
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)

    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Ver detalhes e despesas' }))

    expect(await screen.findByText('Resumo financeiro')).toBeTruthy()
    expect(screen.getByText(`Total da viagem: ${money('165.00')}`)).toBeTruthy()
    expect(screen.getAllByText(/Transporte/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/Alimentação/).length).toBeGreaterThanOrEqual(1)

    // Despesas renderizadas com status da política
    expect(screen.getAllByText(money('45.00')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('✓ Conforme')).toBeTruthy()
    expect(screen.getAllByText(money('120.00')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('⚠ Alerta')).toBeTruthy()
  })

  it('encerra viagem com confirmação e atualiza para somente leitura (S4-15)', async () => {
    const services = makeServices()
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)

    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Ver detalhes e despesas' }))

    expect(await screen.findByText('Resumo financeiro')).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Encerrar viagem' }))

    expect(await screen.findByText(/Tem certeza que deseja encerrar a viagem/)).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Confirmar encerramento' }))

    await waitFor(() => {
      expect(services.trips.close).toHaveBeenCalledWith('trip-1')
    })

    expect(await screen.findByText(/Viagem encerrada com sucesso/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Editar despesa/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Excluir despesa/ })).toBeNull()
  })

  it('edita despesa, mostra a política reavaliada e volta ao detalhe (S4-16)', async () => {
    const services = makeServices()
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)
    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Ver detalhes e despesas' }))
    fireEvent.press(await screen.findByRole('button', { name: `Editar despesa de ${money('45.00')}` }))
    await screen.findByText('Dados da despesa')
    fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '9000')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar alterações' }).props.accessibilityState.disabled).toBe(false))
    fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(services.expenses.update).toHaveBeenCalledWith('exp-1', expect.objectContaining({ amount: '90.00', categoryId: 'cat-1' })))
    expect(await screen.findByText(/Acima do limite\./)).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Voltar à viagem' }))
    expect(await screen.findByText('Resumo financeiro')).toBeTruthy()
  })

  it('edição de despesa que passou à revisão do aprovador mostra o estado na tela de resultado', async () => {
    const services = makeServices()
    ;(services.expenses.update as jest.Mock).mockResolvedValue({
      id: 'exp-1', policyStatus: 'conforme', policyReasons: [], ocrStatus: 'concluido', status: 'revisao_aprovador',
    })
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} polling={{ intervalMs: 60_000, maxAttempts: 0 }} />)
    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Ver detalhes e despesas' }))
    fireEvent.press(await screen.findByRole('button', { name: `Editar despesa de ${money('45.00')}` }))
    await screen.findByText('Dados da despesa')
    fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '9000')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar alterações' }).props.accessibilityState.disabled).toBe(false))
    fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByText('Despesa atualizada')).toBeTruthy()
    expect(screen.getByLabelText('Status da nota: Em análise do aprovador')).toBeTruthy()
    expect(screen.getByText(/Ela fica aguardando a conferência do aprovador/)).toBeTruthy()
  })

  it('pede confirmação antes de excluir e recarrega os totais (S4-16)', async () => {
    const services = makeServices()
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)
    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Ver detalhes e despesas' }))
    fireEvent.press(await screen.findByRole('button', { name: `Excluir despesa de ${money('45.00')}` }))
    expect(services.expenses.remove).not.toHaveBeenCalled()
    fireEvent.press(screen.getByRole('button', { name: 'Cancelar exclusão' }))
    expect(services.expenses.remove).not.toHaveBeenCalled()
    fireEvent.press(screen.getByRole('button', { name: `Excluir despesa de ${money('45.00')}` }))
    fireEvent.press(screen.getByRole('button', { name: 'Confirmar exclusão' }))
    await waitFor(() => expect(services.expenses.remove).toHaveBeenCalledWith('exp-1'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirmar exclusão' })).toBeNull())
  })

  it('não oferece alteração em viagem encerrada', async () => {
    const services = makeServices()
    jest.mocked(services.trips.get).mockResolvedValue({ ...tripDetail1, status: 'encerrada' })
    render(<MobileWorkspace user={user} onLogout={jest.fn()} services={services} />)
    await screen.findByText('Curitiba')
    fireEvent.press(screen.getByRole('button', { name: 'Ver detalhes e despesas' }))
    await screen.findByText('Resumo financeiro')
    expect(screen.queryByRole('button', { name: /Editar despesa/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Excluir despesa/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Encerrar viagem' })).toBeNull()
  })
})
