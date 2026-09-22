import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { InvalidCredentialsError } from './services/auth-errors'
import { ApiClient } from './services/api-client'
import { authService, HttpAuthService } from './services/auth-service'
import { tokenStore } from './services/token-store'

function renderAt(route = '/login/colaborador') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <App />
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  tokenStore.clear()
})

describe('fluxo de autenticação', () => {
  it('renderiza o login do colaborador com os controles principais', () => {
    renderAt()

    expect(screen.getByRole('img', { name: 'Credly' })).toBeInTheDocument()
    expect(screen.getByRole('heading')).toHaveTextContent('Acesse sua conta')
    expect(screen.getByText('Colaborador')).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail corporativo')).toBeInTheDocument()
    expect(screen.getByLabelText('Senha')).toBeInTheDocument()
    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })

  it('valida e foca o e-mail obrigatório antes de enviar', async () => {
    const user = userEvent.setup()
    renderAt()

    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    const email = screen.getByLabelText('E-mail corporativo')
    expect(screen.getByText('Informe o e-mail corporativo.')).toBeInTheDocument()
    expect(screen.getByText('Informe a senha.')).toBeInTheDocument()
    expect(email).toHaveFocus()
    expect(email).toHaveAttribute('aria-invalid', 'true')
  })

  it('rejeita e-mail em formato inválido', async () => {
    const user = userEvent.setup()
    renderAt()

    await user.type(screen.getByLabelText('E-mail corporativo'), 'email-invalido')
    await user.type(screen.getByLabelText('Senha'), 'qualquer-senha')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.getByText('Informe um e-mail válido.')).toBeInTheDocument()
  })

  it('valida o CNPJ opcional quando uma empresa específica é informada', async () => {
    const user = userEvent.setup()
    renderAt()

    await user.click(screen.getByRole('button', { name: 'Entrar em uma empresa específica' }))
    await user.type(screen.getByLabelText('CNPJ da empresa (opcional)'), '123')
    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.type(screen.getByLabelText('Senha'), 'uma-senha')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.getByText('Informe os 14 números do CNPJ.')).toBeInTheDocument()
    expect(screen.getByLabelText('CNPJ da empresa (opcional)')).toHaveFocus()
  })

  it('exibe e oculta a senha preservando o valor', async () => {
    const user = userEvent.setup()
    renderAt()
    const password = screen.getByLabelText('Senha')

    await user.type(password, 'segredo')
    expect(password).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Exibir senha' }))
    expect(password).toHaveAttribute('type', 'text')
    expect(password).toHaveValue('segredo')
    await user.click(screen.getByRole('button', { name: 'Ocultar senha' }))
    expect(password).toHaveAttribute('type', 'password')
  })

  it('desabilita o envio e mostra o estado de carregamento', async () => {
    vi.spyOn(authService, 'login').mockImplementation(() => new Promise(() => undefined))
    const user = userEvent.setup()
    renderAt()

    await user.type(
      screen.getByLabelText('E-mail corporativo'),
      'colaborador@credly.demo',
    )
    await user.type(screen.getByLabelText('Senha'), 'Credly123!')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.getByRole('button', { name: 'Aguarde…' })).toBeDisabled()
  })

  it('mostra uma única mensagem para credenciais inválidas', async () => {
    vi.spyOn(authService, 'login').mockRejectedValueOnce(new InvalidCredentialsError())
    const user = userEvent.setup()
    renderAt()

    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.type(screen.getByLabelText('Senha'), 'senha-incorreta')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('E-mail ou senha inválidos.')).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail corporativo')).toHaveFocus()
  })

  it('permite abrir a recuperação e voltar ao login', async () => {
    const user = userEvent.setup()
    renderAt()

    await user.click(screen.getByRole('link', { name: 'Esqueci minha senha' }))
    expect(screen.getByRole('heading')).toHaveTextContent('Recuperar senha')
    await user.click(screen.getByRole('button', { name: 'Voltar para login' }))
    expect(screen.getByRole('heading')).toHaveTextContent('Acesse sua conta')
  })

  it('avança para a verificação após uma solicitação aceita', async () => {
    vi.spyOn(authService, 'requestPasswordRecovery').mockResolvedValueOnce()
    const user = userEvent.setup()
    renderAt('/recuperar-senha')

    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    expect(await screen.findByRole('heading', { name: 'Verificar código' })).toBeInTheDocument()
  })

  it('valida o código e avança para a redefinição de senha', async () => {
    vi.spyOn(authService, 'verifyRecoveryCode').mockResolvedValueOnce()
    const user = userEvent.setup()
    renderAt('/verificar-codigo?perfil=colaborador&email=pessoa%40empresa.com.br')

    await user.type(screen.getByLabelText('Número 1 do código'), '1')
    await user.type(screen.getByLabelText('Número 2 do código'), '2')
    await user.type(screen.getByLabelText('Número 3 do código'), '3')
    await user.type(screen.getByLabelText('Número 4 do código'), '4')
    await user.click(screen.getByRole('button', { name: 'Verificar código' }))

    expect(await screen.findByRole('heading', { name: 'Redefinir senha' })).toBeInTheDocument()
  })

  it('aceita colar os quatro números do código de uma vez', async () => {
    const user = userEvent.setup()
    renderAt('/verificar-codigo?perfil=colaborador&email=pessoa%40empresa.com.br')

    const firstDigit = screen.getByLabelText('Número 1 do código')
    await user.click(firstDigit)
    await user.paste('1234')

    expect(firstDigit).toHaveValue('1')
    expect(screen.getByLabelText('Número 2 do código')).toHaveValue('2')
    expect(screen.getByLabelText('Número 3 do código')).toHaveValue('3')
    expect(screen.getByLabelText('Número 4 do código')).toHaveValue('4')
  })

  it('não envia um código incompleto', async () => {
    const user = userEvent.setup()
    renderAt('/verificar-codigo?perfil=colaborador&email=pessoa%40empresa.com.br')

    await user.type(screen.getByLabelText('Número 1 do código'), '1')
    await user.click(screen.getByRole('button', { name: 'Verificar código' }))

    expect(screen.getByText('Digite os quatro números do código.')).toBeInTheDocument()
  })

  it('bloqueia a verificação aberta diretamente sem contexto de recuperação', () => {
    renderAt('/verificar-codigo')

    expect(screen.getByLabelText('Número 1 do código')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Verificar código' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Solicitar recuperação' })).toBeEnabled()
  })

  it('impede a redefinição quando as senhas são diferentes', async () => {
    const user = userEvent.setup()
    renderAt('/redefinir-senha?perfil=colaborador&email=pessoa%40empresa.com.br')

    await user.type(screen.getByLabelText('Nova senha'), 'NovaSenha123!')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'OutraSenha123!')
    await user.click(screen.getByRole('button', { name: 'Redefinir' }))

    expect(screen.getByText('As senhas precisam ser iguais.')).toBeInTheDocument()
    expect(screen.getByLabelText('Confirmar nova senha')).toHaveFocus()
  })

  it('bloqueia a redefinição aberta diretamente sem código validado', () => {
    renderAt('/redefinir-senha')

    expect(screen.getByLabelText('Nova senha')).toBeDisabled()
    expect(screen.getByLabelText('Confirmar nova senha')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Redefinir' })).toBeDisabled()
  })

  it.each([
    ['/login/admin-financeiro', 'Admin/Financeiro'],
    ['/login/superadmin', 'Superadmin'],
  ])('aplica o perfil correto em %s', (route, label) => {
    renderAt(route)
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('direciona o usuário para a área permitida pela role retornada pela API', async () => {
    vi.spyOn(authService, 'login').mockResolvedValueOnce({
      user: {
        id: 'user-1',
        name: 'Pessoa Colaboradora',
        email: 'pessoa@empresa.com.br',
        role: 'colaborador',
        tenantId: 'tenant-1',
        tenantName: 'Empresa A',
      },
    })
    const user = userEvent.setup()
    renderAt()

    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.type(screen.getByLabelText('Senha'), 'uma-senha-segura')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('heading', { name: 'Olá, Pessoa Colaboradora' })).toBeInTheDocument()
    expect(screen.getByText(/Empresa A/)).toBeInTheDocument()
    expect(screen.getAllByText('Colaborador')).toHaveLength(2)
    expect(screen.getByText('demo:expenses:view-own')).toBeInTheDocument()
    expect(screen.getByText('Demonstração por papel')).toBeInTheDocument()
  })

  it.each([
    ['colaborador', '/login/colaborador', 'Pessoa Colaboradora', 'Empresa A', 'Viagens próprias'],
    ['admin', '/login/admin-financeiro', 'Pessoa Administradora', 'Empresa A', 'Departamentos'],
    ['financeiro', '/login/admin-financeiro', 'Pessoa Financeira', 'Empresa B', 'Segunda aprovação financeira'],
    ['super_admin', '/login/superadmin', 'Pessoa Super Admin', null, 'Saúde da plataforma'],
  ] as const)(
    'renderiza conteúdo e escopo distintos para %s',
    async (role, route, name, tenantName, expectedArea) => {
      vi.spyOn(authService, 'login').mockResolvedValueOnce({
        user: {
          id: `user-${role}`,
          name,
          email: `${role}@credly.test`,
          role,
          tenantId: tenantName ? `tenant-${tenantName.at(-1)?.toLowerCase()}` : null,
          tenantName,
        },
      })
      const user = userEvent.setup()
      renderAt(route)

      await user.type(screen.getByLabelText('E-mail corporativo'), `${role}@credly.test`)
      await user.type(screen.getByLabelText('Senha'), 'senha-segura')
      await user.click(screen.getByRole('button', { name: 'Entrar' }))

      expect(await screen.findByRole('heading', { name: `Olá, ${name}` })).toBeInTheDocument()
      expect(screen.getByText(expectedArea)).toBeInTheDocument()
      expect(screen.getByText(tenantName ?? 'Sem tenant — escopo global')).toBeInTheDocument()
    },
  )

  it('prioriza a lista real de permissões da API, inclusive quando vazia', async () => {
    vi.spyOn(authService, 'login').mockResolvedValueOnce({
      user: {
        id: 'user-read-only',
        name: 'Admin somente leitura',
        email: 'readonly@empresaa.com',
        role: 'admin',
        tenantId: 'tenant-a',
        tenantName: 'Empresa A',
        permissions: [],
      },
    })
    const user = userEvent.setup()
    renderAt('/login/admin-financeiro')

    await user.type(screen.getByLabelText('E-mail corporativo'), 'readonly@empresaa.com')
    await user.type(screen.getByLabelText('Senha'), 'senha-segura')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('Fornecidas pela API')).toBeInTheDocument()
    expect(screen.getByText('A API não concedeu permissões granulares para esta sessão.')).toBeInTheDocument()
    expect(screen.queryByText('demo:users:view-tenant')).not.toBeInTheDocument()
  })

  it('retorna ao login quando a sessão é invalidada durante o uso', async () => {
    vi.spyOn(authService, 'login').mockImplementationOnce(async () => {
      tokenStore.set({ accessToken: 'access', refreshToken: 'refresh' })
      return {
        user: {
          id: 'user-1',
          name: 'Pessoa Colaboradora',
          email: 'pessoa@empresa.com.br',
          role: 'colaborador',
          tenantId: 'tenant-1',
          tenantName: 'Empresa A',
        },
      }
    })
    const user = userEvent.setup()
    renderAt()

    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.type(screen.getByLabelText('Senha'), 'uma-senha-segura')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('heading', { name: 'Olá, Pessoa Colaboradora' })).toBeInTheDocument()

    act(() => tokenStore.clear())

    expect(await screen.findByRole('heading')).toHaveTextContent('Acesse sua conta')
    expect(screen.queryByText('Olá, Pessoa Colaboradora')).not.toBeInTheDocument()
  })

  it('aceita navegação e envio por teclado', async () => {
    vi.spyOn(authService, 'login').mockRejectedValueOnce(new InvalidCredentialsError())
    const user = userEvent.setup()
    renderAt()

    await user.tab()
    expect(screen.getByLabelText('E-mail corporativo')).toHaveFocus()
    await user.keyboard('pessoa@empresa.com.br')
    await user.tab()
    await user.keyboard('uma-senha{Enter}')

    await waitFor(() => {
      expect(screen.getByText('E-mail ou senha inválidos.')).toBeInTheDocument()
    })
  })
})

describe('mapeamento da sessão da API', () => {
  it('preserva permissões granulares opcionais retornadas por /auth/me', async () => {
    const api = {
      request: vi.fn().mockResolvedValue({
        id: 'user-2',
        name: 'Pessoa Financeira',
        email: 'financeiro@empresa.com.br',
        role: 'financeiro',
        tenant_id: 'tenant-1',
        tenant_name: 'Empresa A',
        permissions: [' reports:view ', 'reports:view', 'payments:process'],
      }),
    } as unknown as ApiClient
    const service = new HttpAuthService(api)

    await expect(service.getCurrentUser()).resolves.toMatchObject({
      role: 'financeiro',
      permissions: ['reports:view', 'payments:process'],
    })
  })
})
