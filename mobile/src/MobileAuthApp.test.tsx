import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { InvalidCredentialsError } from './auth/errors'
import type { AuthUser, MobileAuthService } from './auth/types'
import { MobileAuthApp } from './MobileAuthApp'

const collaborator: AuthUser = {
  id: 'user-1',
  name: 'Colaborador A',
  email: 'colaborador@empresaa.com',
  role: 'colaborador',
  tenantId: 'tenant-a',
  tenantName: 'Empresa A',
}

function createService(overrides: Partial<MobileAuthService> = {}): MobileAuthService {
  return {
    restoreSession: jest.fn().mockResolvedValue(null),
    login: jest.fn().mockResolvedValue(collaborator),
    logout: jest.fn().mockResolvedValue(undefined),
    subscribeToSessionClear: jest.fn().mockReturnValue(() => undefined),
    ...overrides,
  }
}

describe('MobileAuthApp', () => {
  it('renderiza o formulário acessível e valida campos obrigatórios', async () => {
    render(<MobileAuthApp service={createService()} />)
    expect(await screen.findByText('Acesso Credly')).toBeTruthy()

    fireEvent.press(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.getByText('Informe o e-mail corporativo.')).toBeTruthy()
    expect(screen.getByText('Informe a senha.')).toBeTruthy()
    expect(screen.getByLabelText('E-mail corporativo')).toBeTruthy()
    expect(screen.getByLabelText('Senha')).toBeTruthy()
  })

  it('exibe e oculta a senha', async () => {
    render(<MobileAuthApp service={createService()} />)
    await screen.findByRole('header', { name: 'Entrar' })
    const password = screen.getByLabelText('Senha')

    expect(password.props.secureTextEntry).toBe(true)
    fireEvent.press(screen.getByRole('button', { name: 'Exibir senha' }))
    expect(screen.getByLabelText('Senha').props.secureTextEntry).toBe(false)
  })

  it('autentica e exibe somente a área protegida', async () => {
    const service = createService()
    render(<MobileAuthApp service={service} />)
    await screen.findByRole('header', { name: 'Entrar' })

    fireEvent.changeText(screen.getByLabelText('E-mail corporativo'), 'colaborador@empresaa.com')
    fireEvent.changeText(screen.getByLabelText('Senha'), '123456')
    fireEvent.press(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('Olá, Colaborador A')).toBeTruthy()
    expect(service.login).toHaveBeenCalledWith(expect.objectContaining({
      email: 'colaborador@empresaa.com',
      rememberMe: true,
    }))
  })

  it('mostra erro genérico sem sair do formulário', async () => {
    const service = createService({
      login: jest.fn().mockRejectedValue(new InvalidCredentialsError()),
    })
    render(<MobileAuthApp service={service} />)
    await screen.findByRole('header', { name: 'Entrar' })

    fireEvent.changeText(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    fireEvent.changeText(screen.getByLabelText('Senha'), 'incorreta')
    fireEvent.press(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('E-mail ou senha inválidos.')).toBeTruthy()
    expect(screen.getByLabelText('E-mail corporativo')).toBeTruthy()
  })

  it('restaura uma sessão segura e limpa a tela ao sair', async () => {
    const service = createService({ restoreSession: jest.fn().mockResolvedValue(collaborator) })
    render(<MobileAuthApp service={service} />)
    expect(await screen.findByText('Olá, Colaborador A')).toBeTruthy()

    fireEvent.press(screen.getByRole('button', { name: 'Sair com segurança' }))

    await waitFor(() => expect(screen.getByRole('header', { name: 'Entrar' })).toBeTruthy())
    expect(service.logout).toHaveBeenCalledTimes(1)
  })

  it('envia o CNPJ opcional normalizado ao autenticar', async () => {
    const service = createService()
    render(<MobileAuthApp service={service} />)
    await screen.findByRole('header', { name: 'Entrar' })

    fireEvent.changeText(screen.getByLabelText('E-mail corporativo'), 'admin@empresaa.com')
    fireEvent.changeText(screen.getByLabelText('Senha'), '123456')
    fireEvent.press(screen.getByRole('button', { name: 'Entrar em uma empresa específica' }))
    fireEvent.changeText(screen.getByLabelText('CNPJ da empresa'), '11.111.111/1111-11')
    fireEvent.press(screen.getByRole('button', { name: 'Entrar' }))

    await waitFor(() => expect(service.login).toHaveBeenCalledWith(expect.objectContaining({
      tenantCnpj: '11111111111111',
    })))
  })

  it.each([
    ['colaborador', 'Colaborador A', 'Empresa A', 'Minhas viagens'],
    ['admin', 'Admin A', 'Empresa A', 'Usuários'],
    ['financeiro', 'Financeiro A', 'Empresa A', 'Fila de pagamentos'],
    ['super_admin', 'Super Admin', null, 'Tenants'],
  ] as const)('mostra uma experiência distinta para %s', async (role, name, tenantName, area) => {
    const restoredUser: AuthUser = {
      ...collaborator,
      role,
      name,
      tenantId: tenantName ? 'tenant-a' : null,
      tenantName,
    }
    render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(restoredUser) })} />)

    expect(await screen.findByText(`Olá, ${name}`)).toBeTruthy()
    expect(screen.getByText(area)).toBeTruthy()
    expect(screen.getByText(/autorização definitiva depende da API/i)).toBeTruthy()
  })

  it('respeita uma lista vazia de permissões entregue pela API', async () => {
    const readOnlyAdmin: AuthUser = {
      ...collaborator,
      name: 'Admin somente leitura',
      role: 'admin',
      permissions: [],
    }
    render(<MobileAuthApp service={createService({ restoreSession: jest.fn().mockResolvedValue(readOnlyAdmin) })} />)

    expect(await screen.findByText('Permissões retornadas pela API.')).toBeTruthy()
    expect(screen.queryByText('demo:users:tenant')).toBeNull()
  })

  it('volta ao login quando a restauração falha', async () => {
    const service = createService({ restoreSession: jest.fn().mockRejectedValue(new Error('secure store')) })
    render(<MobileAuthApp service={service} />)

    expect(await screen.findByRole('header', { name: 'Entrar' })).toBeTruthy()
  })
})
