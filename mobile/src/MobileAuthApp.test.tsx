import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { ApiError, InvalidCredentialsError } from './auth/errors'
import type { AuthUser, MobileAuthService } from './auth/types'
import { ExpenseSubmissionUncertainError } from './travel/expense-service'
import { MobileAuthApp } from './MobileAuthApp'
import { LoginScreen } from './screens/LoginScreen'
import type { TravelServices } from './travel/MobileWorkspace'

const collaborator: AuthUser = {
  id: 'user-1', name: 'Colaborador A', email: 'colaborador@empresaa.com',
  role: 'colaborador', tenantId: 'tenant-a', tenantName: 'Empresa A',
}
const trip = { id: 'trip-1', origin_city: 'São Paulo', start_date: '2026-10-16', status: 'aberta' as const }

function createService(overrides: Partial<MobileAuthService> = {}): MobileAuthService {
  return {
    restoreSession: jest.fn().mockResolvedValue(null),
    login: jest.fn().mockResolvedValue(collaborator),
    logout: jest.fn().mockResolvedValue(undefined),
    subscribeToSessionClear: jest.fn().mockReturnValue(() => undefined),
    ...overrides,
  }
}

function createTravelServices(overrides: Partial<TravelServices> = {}): TravelServices {
  return {
    trips: { list: jest.fn().mockResolvedValue([trip]) },
    expenses: {
      listCategories: jest.fn().mockResolvedValue([{ id: 'cat-1', name: 'Alimentação', active: true }]),
      create: jest.fn().mockResolvedValue({
        id: 'expense-1', policyStatus: 'alerta', policyReasons: ['Nota exigida pela política.'], ocrStatus: 'pendente',
      }),
    },
    media: {
      capture: jest.fn().mockResolvedValue({ kind: 'ready', receipt: { uri: 'file:///nota.jpg', contentType: 'image/jpeg', sizeBytes: 1000 } }),
      chooseFromGallery: jest.fn().mockResolvedValue({ kind: 'ready', receipt: { uri: 'file:///galeria.jpg', contentType: 'image/jpeg', sizeBytes: 1000 } }),
    },
    receipts: { upload: jest.fn().mockResolvedValue('tenant-a/receipts/nota.jpg') },
    ...overrides,
  }
}

describe('MobileAuthApp', () => {
  it('valida os campos do login', () => {
    render(<LoginScreen onLogin={jest.fn()} />)
    fireEvent.press(screen.getByRole('button', { name: 'Entrar' }))
    expect(screen.getByText('Informe o e-mail corporativo.')).toBeTruthy()
    expect(screen.getByText('Informe a senha.')).toBeTruthy()
  })

  it('mostra erro de credenciais sem sair do formulário', async () => {
    const service = createService({ login: jest.fn().mockRejectedValue(new InvalidCredentialsError()) })
    render(<MobileAuthApp service={service} travelServices={createTravelServices()} />)
    await screen.findByRole('header', { name: 'Entrar' })
    fireEvent.changeText(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    fireEvent.changeText(screen.getByLabelText('Senha'), 'incorreta')
    fireEvent.press(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('E-mail ou senha inválidos.')).toBeTruthy()
  })

  it('restaura a sessão e faz logout', async () => {
    const service = createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })
    render(<MobileAuthApp service={service} travelServices={createTravelServices()} />)
    expect(await screen.findByRole('header', { name: 'Minhas viagens' })).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Sair com segurança' }))
    expect(await screen.findByRole('header', { name: 'Entrar' })).toBeTruthy()
    expect(service.logout).toHaveBeenCalledTimes(1)
  })

  it.each(['admin', 'financeiro', 'super_admin'] as const)('orienta %s a usar o painel web', async (role) => {
    const user = { ...collaborator, role, tenantId: role === 'super_admin' ? null : collaborator.tenantId }
    render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(user) })} travelServices={createTravelServices()} />)
    expect(await screen.findByRole('header', { name: 'Acesso pelo painel web' })).toBeTruthy()
    expect(screen.queryByRole('header', { name: 'Minhas viagens' })).toBeNull()
  })

  it('captura, envia a nota e mostra o resultado devolvido pela API', async () => {
    const travel = createTravelServices()
    render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })} travelServices={travel} />)
    fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em São Paulo' }))
    expect(screen.getByText(/o aparelho pedirá permissão/i)).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Abrir câmera' }))
    expect(await screen.findByLabelText('Prévia da nota fiscal')).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Enviar nota' }))
    expect(await screen.findByText(/nota enviada com sucesso/i)).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Continuar para despesa' }))
    fireEvent.press(await screen.findByRole('radio', { name: 'Alimentação' }))
    fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '1234')
    fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))
    expect(await screen.findByText(/Nota exigida pela política/)).toBeTruthy()
    expect(screen.getByText('Alerta')).toBeTruthy()
    expect(travel.expenses.create).toHaveBeenCalledWith(expect.objectContaining({
      amount: '12.34', objectKey: 'tenant-a/receipts/nota.jpg',
    }))
  })

  it('oferece galeria quando a câmera é negada', async () => {
    const travel = createTravelServices({
      media: { capture: jest.fn().mockResolvedValue({ kind: 'camera-denied' }), chooseFromGallery: jest.fn().mockResolvedValue({ kind: 'cancelled' }) },
    })
    render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })} travelServices={travel} />)
    fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em São Paulo' }))
    fireEvent.press(screen.getByRole('button', { name: 'Abrir câmera' }))
    expect(await screen.findByText(/Permissão da câmera negada/i)).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Escolher da galeria' }))
    await waitFor(() => expect(travel.media.chooseFromGallery).toHaveBeenCalledTimes(1))
  })

  it('mantém a foto para repetir um upload que falhou', async () => {
    const upload = jest.fn().mockRejectedValueOnce(new Error('Sem conexão')).mockResolvedValueOnce('key')
    const travel = createTravelServices({ receipts: { upload } })
    render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })} travelServices={travel} />)
    fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em São Paulo' }))
    fireEvent.press(screen.getByRole('button', { name: 'Abrir câmera' }))
    fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))
    expect(await screen.findByText('Sem conexão')).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: 'Tentar enviar novamente' }))
    expect(await screen.findByText(/nota enviada com sucesso/i)).toBeTruthy()
    expect(travel.media.capture).toHaveBeenCalledTimes(1)
    expect(upload).toHaveBeenCalledTimes(2)
  })

  it('expõe o bloqueio real de categorias para colaborador, sem fallback local', async () => {
    const travel = createTravelServices({ expenses: {
      listCategories: jest.fn().mockRejectedValue(new ApiError('Apenas Admin', 403)), create: jest.fn(),
    } })
    render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })} travelServices={travel} />)
    fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em São Paulo' }))
    fireEvent.press(screen.getByRole('button', { name: 'Continuar sem nota' }))
    expect(await screen.findByText(/acesso às categorias não está autorizado/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(true)
  })
})

it('permite restaurar após falha transitória sem abrir área protegida', async () => {
  const service = createService({ restoreSession: jest.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(collaborator) })
  render(<MobileAuthApp service={service} travelServices={createTravelServices()} />)
  expect(await screen.findByText('Não foi possível validar sua sessão')).toBeTruthy()
  expect(screen.queryByRole('header', { name: 'Minhas viagens' })).toBeNull()
  fireEvent.press(screen.getByRole('button', { name: 'Tentar restaurar sessão' }))
  expect(await screen.findByRole('header', { name: 'Minhas viagens' })).toBeTruthy()
})

async function openExpense(travel: TravelServices) {
  render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })} travelServices={travel} />)
  fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em São Paulo' }))
  fireEvent.press(screen.getByRole('button', { name: 'Continuar sem nota' }))
  fireEvent.press(await screen.findByRole('radio', { name: 'Alimentação' }))
  fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '1234')
}
it('preserva dados após erro 422, permite correção e envia somente uma vez por toque', async () => {
  const create = jest.fn().mockRejectedValueOnce(new ApiError('Categoria temporariamente inválida', 422)).mockResolvedValueOnce({ id: '2', policyStatus: 'conforme', policyReasons: [], ocrStatus: null })
  const travel = createTravelServices({ expenses: { listCategories: jest.fn().mockResolvedValue([{ id: 'cat-1', name: 'Alimentação', active: true }]), create } })
  await openExpense(travel)
  fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))
  expect(await screen.findByText('Categoria temporariamente inválida')).toBeTruthy()
  expect(screen.getByLabelText('Valor da despesa').props.value).toBe('R$ 12,34')
  fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))
  expect(await screen.findByText('Conforme')).toBeTruthy()
  expect(create).toHaveBeenCalledTimes(2)
})
it('bloqueia novo POST quando não sabe se a despesa foi registrada', async () => {
  const create = jest.fn().mockRejectedValue(new ExpenseSubmissionUncertainError())
  const travel = createTravelServices({ expenses: { listCategories: jest.fn().mockResolvedValue([{ id: 'cat-1', name: 'Alimentação', active: true }]), create } })
  await openExpense(travel)
  fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))
  expect(await screen.findByText(/Envio sem confirmação:/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(true)
  expect(screen.getByLabelText('Valor da despesa').props.value).toBe('R$ 12,34')
  expect(create).toHaveBeenCalledTimes(1)
})
it.each([['conforme', 'Conforme'], ['alerta', 'Alerta'], ['violacao', 'Violação']] as const)('apresenta %s com motivos reais', async (status, label) => {
  const travel = createTravelServices({ expenses: {
    listCategories: jest.fn().mockResolvedValue([{ id: 'cat-1', name: 'Alimentação', active: true }]),
    create: jest.fn().mockResolvedValue({ id: 'e', policyStatus: status, policyReasons: ['Motivo da API'], ocrStatus: null }),
  } })
  await openExpense(travel)
  fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))
  expect(await screen.findByText(label)).toBeTruthy()
  expect(screen.getByText(/Motivo da API/)).toBeTruthy()
})
it('preserva foto enviada e formulário ao voltar para a nota', async () => {
  const travel = createTravelServices()
  render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })} travelServices={travel} />)
  fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em São Paulo' }))
  fireEvent.press(screen.getByRole('button', { name: 'Abrir câmera' }))
  fireEvent.press(await screen.findByRole('button', { name: 'Enviar nota' }))
  fireEvent.press(await screen.findByRole('button', { name: 'Continuar para despesa' }))
  fireEvent.press(await screen.findByRole('radio', { name: 'Alimentação' }))
  fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '999')
  fireEvent.press(screen.getByRole('button', { name: 'Voltar' }))
  expect(await screen.findByText(/Nota enviada com sucesso/)).toBeTruthy()
  fireEvent.press(screen.getByRole('button', { name: 'Continuar para despesa' }))
  await screen.findByRole('radio', { name: 'Alimentação' })
  expect(screen.getByLabelText('Valor da despesa').props.value).toBe('R$ 9,99')
  expect(travel.receipts.upload).toHaveBeenCalledTimes(1)
})
it('rejeita data anterior ao início da viagem sem enviar', async () => {
  const travel = createTravelServices()
  await openExpense(travel)
  fireEvent.changeText(screen.getByLabelText('Data da despesa'), '2026-10-15')
  fireEvent.press(screen.getByRole('button', { name: 'Salvar despesa' }))
  expect(await screen.findByText('A data da despesa não pode ser anterior ao início da viagem.')).toBeTruthy()
  expect(travel.expenses.create).not.toHaveBeenCalled()
})

it('não associa comprovante nem permite avançar como enviado antes de terminar upload', async () => {
  let complete!: (key: string) => void
  const upload = jest.fn((_receipt, onProgress: (fraction: number) => void) => {
    onProgress(0.5)
    return new Promise<string>((resolve) => { complete = resolve })
  })
  const travel = createTravelServices({ receipts: { upload } })
  render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })} travelServices={travel} />)
  fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em São Paulo' }))
  fireEvent.press(screen.getByRole('button', { name: 'Abrir câmera' }))
  const send = await screen.findByRole('button', { name: 'Enviar nota' })
  fireEvent.press(send)
  fireEvent.press(send)
  expect(await screen.findByText('Enviando: 50%')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Continuar para despesa' })).toBeNull()
  expect(upload).toHaveBeenCalledTimes(1)
  complete('tenant/key')
  expect(await screen.findByRole('button', { name: 'Continuar para despesa' })).toBeTruthy()
})
it('oferece configurações quando câmera está bloqueada', async () => {
  const travel = createTravelServices({ media: { capture: jest.fn().mockResolvedValue({ kind: 'camera-denied', canAskAgain: false }), chooseFromGallery: jest.fn() } })
  render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })} travelServices={travel} />)
  fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em São Paulo' }))
  fireEvent.press(screen.getByRole('button', { name: 'Abrir câmera' }))
  expect(await screen.findByRole('button', { name: 'Abrir configurações do aparelho' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Escolher da galeria' }).props.accessibilityState.disabled).toBe(false)
})
