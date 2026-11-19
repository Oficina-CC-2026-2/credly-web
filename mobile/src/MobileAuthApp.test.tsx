import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { ApiError, ApiUnavailableError, InvalidCredentialsError } from './auth/errors'
import type { AuthUser, MobileAuthService } from './auth/types'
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
    trips: {
      list: jest.fn().mockResolvedValue([trip]),
      create: jest.fn().mockResolvedValue(trip),
      get: jest.fn().mockResolvedValue({ ...trip, expenses: [], totals_by_category: [], total: '0.00' }),
      close: jest.fn().mockResolvedValue({
        id: trip.id,
        origin_city: trip.origin_city,
        start_date: trip.start_date,
        end_date: '2026-10-22',
        status: 'encerrada',
        summary: { total: '0.00', expense_count: 0, totals_by_category: [], closed_at: '2026-10-22T10:00:00Z' },
      }),
      reopen: jest.fn(),
    },
    expenses: {
      update: jest.fn(), remove: jest.fn(),
      listCategories: jest.fn().mockResolvedValue([{ id: 'cat-1', name: 'Alimentação', active: true }]),
      create: jest.fn().mockResolvedValue({
        id: 'expense-1', policyStatus: 'alerta', policyReasons: ['Nota exigida pela política.'], ocrStatus: 'pendente',
      }),
    },
    media: {
      capture: jest.fn().mockResolvedValue({ kind: 'ready', receipt: { uri: 'file:///nota.jpg', contentType: 'image/jpeg', sizeBytes: 1000 } }),
      chooseFromGallery: jest.fn().mockResolvedValue({ kind: 'ready', receipt: { uri: 'file:///galeria.jpg', contentType: 'image/jpeg', sizeBytes: 1000 } }),
    },
    receipts: { upload: jest.fn().mockResolvedValue('tenant-a/receipts/nota.jpg'), read: jest.fn() },
    ocr: {
      get: jest.fn().mockRejectedValue(new Error('OCR não usado neste teste')),
      correct: jest.fn().mockRejectedValue(new Error('OCR não usado neste teste')),
    },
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

  it('mantém a sessão e oferece tentar de novo quando a restauração falha por falta de conexão', async () => {
    const restoreSession = jest.fn()
      .mockRejectedValueOnce(new ApiUnavailableError())
      .mockResolvedValueOnce(collaborator)
    const service = createService({ restoreSession })
    render(<MobileAuthApp service={service} travelServices={createTravelServices()} />)

    expect(await screen.findByRole('header', { name: 'Sem conexão' })).toBeTruthy()
    expect(screen.queryByRole('header', { name: 'Entrar' })).toBeNull()
    expect(service.logout).not.toHaveBeenCalled()

    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByRole('header', { name: 'Minhas viagens' })).toBeTruthy()
    expect(restoreSession).toHaveBeenCalledTimes(2)
  })

  it('permite descartar a sessão salva e entrar com outra conta quando continua sem conexão', async () => {
    const service = createService({ restoreSession: jest.fn().mockRejectedValue(new ApiUnavailableError()) })
    render(<MobileAuthApp service={service} travelServices={createTravelServices()} />)

    await screen.findByRole('header', { name: 'Sem conexão' })
    fireEvent.press(screen.getByRole('button', { name: 'Entrar com outra conta' }))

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
    const travel = createTravelServices({ receipts: { upload, read: jest.fn() } })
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
      update: jest.fn(), remove: jest.fn(),
      listCategories: jest.fn().mockRejectedValue(new ApiError('Apenas Admin', 403)), create: jest.fn(),
    } })
    render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })} travelServices={travel} />)
    fireEvent.press(await screen.findByRole('button', { name: 'Registrar despesa em São Paulo' }))
    fireEvent.press(screen.getByRole('button', { name: 'Continuar sem nota' }))
    expect(await screen.findByText(/API ainda não permite que colaboradores consultem as categorias/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar despesa' }).props.accessibilityState.disabled).toBe(true)
  })
})
