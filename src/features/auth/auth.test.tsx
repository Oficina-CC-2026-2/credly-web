import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { ApiError, ApiUnavailableError, InvalidCredentialsError } from './services/auth-errors'
import { ApiClient } from './services/api-client'
import { authService, HttpAuthService } from './services/auth-service'
import { passwordRecoveryService } from './services/password-recovery-service'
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

  it('avisa o tempo de espera quando o login é bloqueado por excesso de tentativas (429)', async () => {
    vi.spyOn(authService, 'login').mockRejectedValueOnce(
      new ApiError('Muitas tentativas. Aguarde 2 minutos e tente novamente.', 429, 90),
    )
    const user = userEvent.setup()
    renderAt()

    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.type(screen.getByLabelText('Senha'), 'senha-incorreta')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Acesso bloqueado temporariamente por excesso de tentativas')
    expect(alert).toHaveTextContent('Aguarde 2 minutos')
    expect(alert).toHaveTextContent('Esqueci minha senha')
  })

  it('no bloqueio sem Retry-After pede alguns minutos, sem inventar um número', async () => {
    vi.spyOn(authService, 'login').mockRejectedValueOnce(new ApiError('Muitas tentativas.', 429))
    const user = userEvent.setup()
    renderAt()

    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.type(screen.getByLabelText('Senha'), 'senha-incorreta')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Aguarde alguns minutos')
  })

  it.each([false, true])('envia rememberMe=%s ao entrar e explica quanto tempo a sessão dura', async (rememberMe) => {
    const login = vi.spyOn(authService, 'login').mockRejectedValueOnce(new InvalidCredentialsError())
    const user = userEvent.setup()
    renderAt()

    expect(screen.getByRole('status')).toHaveTextContent('somente até você fechar o navegador')
    if (rememberMe) {
      await user.click(screen.getByRole('checkbox', { name: 'Manter-me conectado' }))
      expect(screen.getByRole('status')).toHaveTextContent('mantida neste navegador')
    }
    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.type(screen.getByLabelText('Senha'), 'uma-senha')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    await waitFor(() => expect(login).toHaveBeenCalledWith(
      'collaborator',
      expect.objectContaining({ email: 'pessoa@empresa.com.br', rememberMe }),
    ))
  })

  it('permite abrir a recuperação e voltar ao login', async () => {
    const user = userEvent.setup()
    renderAt()

    await user.click(screen.getByRole('link', { name: 'Esqueci minha senha' }))
    expect(screen.getByRole('heading')).toHaveTextContent('Recuperar senha')
    await user.click(screen.getByRole('button', { name: 'Voltar para login' }))
    expect(screen.getByRole('heading')).toHaveTextContent('Acesse sua conta')
  })

  it('pede o link de recuperação e avança para a confirmação do envio', async () => {
    const requestReset = vi.spyOn(passwordRecoveryService, 'requestReset').mockResolvedValueOnce()
    const user = userEvent.setup()
    renderAt('/recuperar-senha')

    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    expect(await screen.findByRole('heading', { name: 'Confira seu e-mail' })).toBeInTheDocument()
    expect(requestReset).toHaveBeenCalledWith('pessoa@empresa.com.br')
    expect(screen.getByText(/pessoa@empresa.com.br estiver cadastrado/)).toBeInTheDocument()
  })

  it('mostra o erro quando o pedido de recuperação falha', async () => {
    vi.spyOn(passwordRecoveryService, 'requestReset').mockRejectedValueOnce(
      new ApiError('Muitas tentativas. Aguarde um pouco e tente novamente.', 429),
    )
    const user = userEvent.setup()
    renderAt('/recuperar-senha')

    await user.type(screen.getByLabelText('E-mail corporativo'), 'pessoa@empresa.com.br')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    expect(await screen.findByText('Muitas tentativas. Aguarde um pouco e tente novamente.')).toBeInTheDocument()
    expect(screen.getByRole('heading')).toHaveTextContent('Recuperar senha')
  })

  it('libera o reenvio do link depois da espera', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const requestReset = vi.spyOn(passwordRecoveryService, 'requestReset').mockResolvedValue()
      renderAt('/verificar-codigo?perfil=colaborador&email=pessoa%40empresa.com.br')

      const resend = screen.getByRole('button', { name: 'Reenviar link' })
      expect(resend).toBeDisabled()
      // um segundo por vez: cada tique renderiza de novo e agenda o seguinte
      for (let second = 0; second < 61; second += 1) {
        await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
      }
      expect(resend).toBeEnabled()

      await act(async () => { resend.click() })
      expect(requestReset).toHaveBeenCalledWith('pessoa@empresa.com.br')
      expect(await screen.findByText('Enviamos um novo link para o seu e-mail.')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('bloqueia a confirmação aberta diretamente sem contexto de recuperação', () => {
    renderAt('/verificar-codigo')

    expect(screen.queryByRole('button', { name: 'Reenviar link' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Solicitar recuperação' })).toBeEnabled()
  })

  it('impede a redefinição quando as senhas são diferentes', async () => {
    const user = userEvent.setup()
    renderAt('/redefinir-senha?perfil=colaborador&token=token-do-link')

    await user.type(screen.getByLabelText('Nova senha'), 'NovaSenha123!')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'OutraSenha123!')
    await user.click(screen.getByRole('button', { name: 'Redefinir' }))

    expect(screen.getByText('As senhas precisam ser iguais.')).toBeInTheDocument()
    expect(screen.getByLabelText('Confirmar nova senha')).toHaveFocus()
  })

  it('redefine a senha com o token do link e volta ao login', async () => {
    const resetPassword = vi.spyOn(passwordRecoveryService, 'resetPassword').mockResolvedValueOnce()
    const user = userEvent.setup()
    renderAt('/redefinir-senha?perfil=colaborador&token=token-do-link')

    await user.type(screen.getByLabelText('Nova senha'), 'NovaSenha123!')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'NovaSenha123!')
    await user.click(screen.getByRole('button', { name: 'Redefinir' }))

    expect(await screen.findByText('Senha redefinida. Você já pode entrar com a nova senha.')).toBeInTheDocument()
    expect(resetPassword).toHaveBeenCalledWith('token-do-link', 'NovaSenha123!')
    expect(await screen.findByRole('heading', { name: /Acesse sua conta/ }, { timeout: 3000 })).toBeInTheDocument()
  })

  it('remove o token da URL assim que a tela de redefinição o lê', () => {
    const replaceState = vi.spyOn(window.history, 'replaceState')
    renderAt('/redefinir-senha?perfil=colaborador&token=token-do-link')

    expect(replaceState).toHaveBeenCalledWith(null, '', expect.not.stringContaining('token='))
  })

  it('pede um novo link quando o backend recusa o token', async () => {
    vi.spyOn(passwordRecoveryService, 'resetPassword').mockRejectedValueOnce(new ApiError('Token inválido', 400))
    const user = userEvent.setup()
    renderAt('/redefinir-senha?perfil=colaborador&token=token-vencido')

    await user.type(screen.getByLabelText('Nova senha'), 'NovaSenha123!')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'NovaSenha123!')
    await user.click(screen.getByRole('button', { name: 'Redefinir' }))

    expect(await screen.findByText(/inválido ou expirou/)).toBeInTheDocument()
    expect(screen.getByLabelText('Nova senha')).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Solicitar novo link' }))
    expect(await screen.findByRole('heading', { name: 'Recuperar senha' })).toBeInTheDocument()
  })

  it('mostra o detalhe da política de senha quando o backend responde 422', async () => {
    vi.spyOn(passwordRecoveryService, 'resetPassword').mockRejectedValueOnce(
      new ApiError('new_password: senha muito comum', 422),
    )
    const user = userEvent.setup()
    renderAt('/redefinir-senha?token=token-do-link')

    await user.type(screen.getByLabelText('Nova senha'), 'senha1234')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'senha1234')
    await user.click(screen.getByRole('button', { name: 'Redefinir' }))

    expect(await screen.findByText('new_password: senha muito comum')).toBeInTheDocument()
    expect(screen.getByLabelText('Nova senha')).toBeEnabled()
  })

  it('bloqueia a redefinição aberta diretamente sem o token do link', () => {
    renderAt('/redefinir-senha')

    expect(screen.getByLabelText('Nova senha')).toBeDisabled()
    expect(screen.getByLabelText('Confirmar nova senha')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Redefinir' })).toBeDisabled()
    expect(screen.getByText(/link de redefinição está incompleto/)).toBeInTheDocument()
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
    expect(screen.queryByText('demo:expenses:view-own')).not.toBeInTheDocument()
    expect(screen.queryByText('Demonstração por papel')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Limites desta demonstração')).not.toBeInTheDocument()
    expect(screen.queryByText('Áreas bloqueadas')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver notificações →' })).toHaveAttribute('href', '/app/notificacoes')
  })

  it.each([
    ['colaborador', '/login/colaborador', 'Pessoa Colaboradora', 'Empresa A', 'Viagens próprias'],
    ['admin', '/login/admin-financeiro', 'Pessoa Administradora', 'Empresa A', 'Departamentos'],
    ['financeiro', '/login/admin-financeiro', 'Pessoa Financeira', 'Empresa B', 'Viagens do tenant (leitura)'],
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

  it('não mostra permissões de demonstração nem pagamentos ao financeiro', async () => {
    vi.spyOn(authService, 'login').mockResolvedValueOnce({
      user: {
        id: 'user-fin',
        name: 'Pessoa Financeira',
        email: 'fin@empresaa.com',
        role: 'financeiro',
        tenantId: 'tenant-a',
        tenantName: 'Empresa A',
      },
    })
    const user = userEvent.setup()
    renderAt('/login/admin-financeiro')

    await user.type(screen.getByLabelText('E-mail corporativo'), 'fin@empresaa.com')
    await user.type(screen.getByLabelText('Senha'), 'senha-segura')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('heading', { name: 'Olá, Pessoa Financeira' })).toBeInTheDocument()
    expect(screen.queryByText('Permissões')).not.toBeInTheDocument()
    expect(screen.queryByText(/demo:/)).not.toBeInTheDocument()
    expect(screen.queryByText('Segunda aprovação financeira')).not.toBeInTheDocument()
    expect(screen.queryByText('Status de pagamentos')).not.toBeInTheDocument()
    expect(screen.queryByText('Pagamentos e reembolsos')).not.toBeInTheDocument()
    expect(screen.queryByText('Áreas bloqueadas')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Viagens da empresa' })).toHaveAttribute('href', '/app/financeiro/viagens')
  })

  it('retorna ao login quando a sessão é invalidada durante o uso', async () => {
    vi.spyOn(authService, 'login').mockImplementationOnce(async () => {
      tokenStore.set({ accessToken: 'access' })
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

  describe('sessão que o servidor deixou de aceitar', () => {
    const collaborator = {
      id: 'user-1',
      name: 'Pessoa Colaboradora',
      email: 'pessoa@empresa.com.br',
      role: 'colaborador' as const,
      tenantId: 'tenant-1',
      tenantName: 'Empresa A',
    }

    async function openProtectedPage() {
      tokenStore.set({ accessToken: 'access' })
      vi.spyOn(authService, 'getCurrentUser').mockResolvedValue(collaborator)
      renderAt('/app/colaborador')
      expect(await screen.findByRole('heading', { name: 'Olá, Pessoa Colaboradora' })).toBeInTheDocument()
    }

    it('leva ao login do perfil e avisa que a sessão expirou, não que a senha está errada', async () => {
      await openProtectedPage()

      act(() => tokenStore.clear('expired'))

      expect(await screen.findByRole('heading')).toHaveTextContent('Acesse sua conta')
      expect(screen.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeInTheDocument()
      expect(screen.queryByText('E-mail ou senha inválidos.')).not.toBeInTheDocument()
    })

    it('sair por vontade própria não mostra o aviso de sessão expirada', async () => {
      await openProtectedPage()

      act(() => tokenStore.clear())

      expect(await screen.findByRole('heading')).toHaveTextContent('Acesse sua conta')
      expect(screen.queryByText(/sessão expirou/)).not.toBeInTheDocument()
    })
  })

  it('mantém a sessão e oferece nova tentativa quando a restauração falha por rede', async () => {
    tokenStore.set({ accessToken: 'access' })
    const getCurrentUser = vi.spyOn(authService, 'getCurrentUser')
      .mockRejectedValueOnce(new ApiUnavailableError())
      .mockResolvedValueOnce({
        id: 'user-1',
        name: 'Pessoa Colaboradora',
        email: 'pessoa@empresa.com.br',
        role: 'colaborador',
        tenantId: 'tenant-1',
        tenantName: 'Empresa A',
      })
    const user = userEvent.setup()
    renderAt('/app/colaborador')

    expect(await screen.findByRole('heading', { name: 'Sem conexão' })).toBeInTheDocument()
    expect(tokenStore.hasSession()).toBe(true)
    expect(localStorage.length + sessionStorage.length).toBe(0)

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByRole('heading', { name: 'Olá, Pessoa Colaboradora' })).toBeInTheDocument()
    expect(getCurrentUser).toHaveBeenCalledTimes(2)
  })

  it('encerra a sessão quando o servidor recusa a restauração de forma definitiva', async () => {
    tokenStore.set({ accessToken: 'access' })
    vi.spyOn(authService, 'getCurrentUser').mockRejectedValueOnce(new InvalidCredentialsError())
    renderAt('/app/colaborador')

    expect(await screen.findByRole('heading')).toHaveTextContent('Acesse sua conta')
    expect(tokenStore.hasSession()).toBe(false)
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
