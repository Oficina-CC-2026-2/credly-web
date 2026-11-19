import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiUnavailableError, InvalidCredentialsError, SessionExpiredError } from './auth-errors'
import { ApiClient } from './api-client'
import { HttpAuthService } from './auth-service'
import { tokenStore } from './token-store'

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

beforeEach(() => {
  tokenStore.clear()
})

describe('integração HTTP de autenticação', () => {
  it('faz login, mantém tokens em memória e carrega /auth/me', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        access_token: 'access-1', refresh_token: 'refresh-1', token_type: 'bearer', expires_in: 1800,
      }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'user-1', name: 'Admin A', email: 'admin@empresaa.com', role: 'admin',
        tenant_id: 'tenant-a', tenant_name: 'Empresa A',
      }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    const result = await service.login('adminFinance', {
      email: 'ADMIN@EMPRESAA.COM', password: '123456', tenantCnpj: '00000000000000',
    })

    expect(fetcher).toHaveBeenNthCalledWith(1, '/api/auth/login', expect.objectContaining({ method: 'POST' }))
    const loginBody = JSON.parse(String(fetcher.mock.calls[0][1]?.body))
    expect(loginBody).toEqual({
      email: 'admin@empresaa.com', password: '123456', tenant_cnpj: '00000000000000',
    })
    const meHeaders = fetcher.mock.calls[1][1]?.headers as Headers
    expect(meHeaders.get('Authorization')).toBe('Bearer access-1')
    expect(result.user).toMatchObject({ role: 'admin', tenantName: 'Empresa A' })
    expect(tokenStore.hasSession()).toBe(true)
    expect(localStorage.getItem('credly:auth:tokens:v1')).toBeNull()
  })

  it.each([
    ['localStorage', true],
    ['sessionStorage', false],
  ])('login guarda o refresh token no %s conforme "Manter-me conectado"', async (name, rememberMe) => {
    sessionStorage.clear()
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'access-1', refresh_token: 'refresh-1', token_type: 'bearer', expires_in: 300 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'user-1', name: 'Admin A', email: 'admin@empresaa.com', role: 'admin',
        tenant_id: 'tenant-a', tenant_name: 'Empresa A',
      }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    await service.login('adminFinance', { email: 'admin@empresaa.com', password: '123456', rememberMe })

    const [kept, other] = name === 'localStorage' ? [localStorage, sessionStorage] : [sessionStorage, localStorage]
    expect(kept.getItem('credly:auth:refresh:v1')).toBe('refresh-1')
    expect(other.getItem('credly:auth:refresh:v1')).toBeNull()
  })

  it('renova o token após 401 e repete a requisição uma única vez', async () => {
    tokenStore.set({ accessToken: 'expired', refreshToken: 'refresh-1' })
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'Token inválido' }, 401))
      .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed', token_type: 'bearer', expires_in: 1800 }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })

    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(fetcher.mock.calls[1][0]).toBe('/api/auth/refresh')
    expect((fetcher.mock.calls[2][1]?.headers as Headers).get('Authorization')).toBe('Bearer renewed')
  })

  it('compartilha um único refresh entre requisições simultâneas', async () => {
    tokenStore.set({ accessToken: 'expired', refreshToken: 'refresh-1' })
    let refreshCalls = 0
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1
        await Promise.resolve()
        return jsonResponse({ access_token: 'renewed' })
      }
      const authorization = (init?.headers as Headers).get('Authorization')
      return authorization === 'Bearer expired'
        ? jsonResponse({ detail: 'expired' }, 401)
        : jsonResponse({ ok: true })
    })
    const client = new ApiClient('/api', fetcher as typeof fetch)

    const result = await Promise.all([
      client.request('/one', { authenticated: true }),
      client.request('/two', { authenticated: true }),
    ])

    expect(result).toEqual([{ ok: true }, { ok: true }])
    expect(refreshCalls).toBe(1)
  })

  it('limpa a sessão quando o refresh é rejeitado', async () => {
    tokenStore.set({ accessToken: 'expired', refreshToken: 'invalid-refresh' })
    const onSessionCleared = vi.fn()
    const unsubscribe = tokenStore.subscribeToClear(onSessionCleared)
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: 'invalid' }, 401))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/private', { authenticated: true })).rejects.toBeInstanceOf(InvalidCredentialsError)
    expect(tokenStore.hasSession()).toBe(false)
    expect(onSessionCleared).toHaveBeenCalledOnce()
    unsubscribe()
  })

  it.each([400, 401, 403])('limpa a sessão quando o refresh responde %i', async (status) => {
    tokenStore.set({ accessToken: 'expired', refreshToken: 'refresh-1' })
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: 'recusado' }, status))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/private', { authenticated: true })).rejects.toBeTruthy()

    expect(tokenStore.hasSession()).toBe(false)
    expect(localStorage.getItem('credly:auth:refresh:v1')).toBeNull()
  })

  // Regressão (revisão M1): uma falha transitória no refresh apagava o refresh token de 7 dias.
  describe('falha transitória no refresh', () => {
    const REFRESH_KEY = 'credly:auth:refresh:v1'

    it('mantém a sessão quando a rede cai durante o refresh', async () => {
      tokenStore.set({ accessToken: 'a1', refreshToken: 'r1', rememberMe: true })
      const onSessionCleared = vi.fn()
      const unsubscribe = tokenStore.subscribeToClear(onSessionCleared)
      const fetcher = vi.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockRejectedValueOnce(new TypeError('offline'))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      await expect(client.request('/trips', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)

      expect(tokenStore.hasSession()).toBe(true)
      expect(localStorage.getItem(REFRESH_KEY)).toBe('r1')
      expect(onSessionCleared).not.toHaveBeenCalled()
      unsubscribe()
    })

    it('mantém a sessão quando o refresh estoura o timeout', async () => {
      tokenStore.set({ accessToken: 'a1', refreshToken: 'r1', rememberMe: true })
      const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).endsWith('/auth/refresh')) return Promise.resolve(jsonResponse({ detail: 'x' }, 401))
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        })
      })
      const client = new ApiClient('/api', fetcher as typeof fetch, 20)

      await expect(client.request('/trips', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)

      expect(tokenStore.hasSession()).toBe(true)
      expect(localStorage.getItem(REFRESH_KEY)).toBe('r1')
    })

    it.each([500, 502, 503, 429])('mantém a sessão quando o refresh responde %i', async (status) => {
      tokenStore.set({ accessToken: 'a1', refreshToken: 'r1', rememberMe: true })
      const fetcher = vi.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockResolvedValueOnce(jsonResponse({ detail: 'Autenticação indisponível' }, status))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      await expect(client.request('/trips', { authenticated: true })).rejects.toMatchObject({ status })

      expect(tokenStore.hasSession()).toBe(true)
      expect(localStorage.getItem(REFRESH_KEY)).toBe('r1')
    })

    it('a chamada seguinte renova com o mesmo refresh token quando a rede volta', async () => {
      tokenStore.set({ accessToken: 'a1', refreshToken: 'r1', rememberMe: true })
      const fetcher = vi.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockRejectedValueOnce(new TypeError('offline'))
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockResolvedValueOnce(jsonResponse({ access_token: 'a2' }))
        .mockResolvedValueOnce(jsonResponse({ ok: true }))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      await expect(client.request('/trips', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)
      await expect(client.request('/trips', { authenticated: true })).resolves.toEqual({ ok: true })

      expect(JSON.parse(String(fetcher.mock.calls[3][1]?.body))).toEqual({ refresh_token: 'r1' })
      expect(tokenStore.getAccessToken()).toBe('a2')
    })
  })

  // Regressão (revisão M5): um segundo 401, depois de o refresh dar certo, virava "E-mail ou senha
  // inválidos." e deixava a sessão morta aberta.
  describe('401 autenticado que sobrevive ao refresh', () => {
    it('encerra a sessão e diz que ela expirou, sem a mensagem do login', async () => {
      tokenStore.set({ accessToken: 'a1', refreshToken: 'r1' })
      const onSessionCleared = vi.fn()
      const unsubscribe = tokenStore.subscribeToClear(onSessionCleared)
      const fetcher = vi.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockResolvedValueOnce(jsonResponse({ access_token: 'a2' }))
        .mockResolvedValueOnce(jsonResponse({ detail: 'y' }, 401))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      const error = await client.request('/trips', { authenticated: true }).catch((reason) => reason)

      expect(error).toBeInstanceOf(SessionExpiredError)
      if (!(error instanceof Error)) throw new Error('expected an Error')
      expect(error.message).toBe('Sua sessão expirou. Entre novamente para continuar.')
      expect(error.message).not.toMatch(/senha/i)
      expect(tokenStore.hasSession()).toBe(false)
      expect(onSessionCleared).toHaveBeenCalledOnce()
      expect(onSessionCleared).toHaveBeenCalledWith('expired')
      unsubscribe()
    })

    it('refresh recusado também termina em "sessão expirou" e avisa o motivo', async () => {
      tokenStore.set({ accessToken: 'a1', refreshToken: 'r1' })
      const onSessionCleared = vi.fn()
      const unsubscribe = tokenStore.subscribeToClear(onSessionCleared)
      const fetcher = vi.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockResolvedValueOnce(jsonResponse({ detail: 'inválido' }, 401))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      await expect(client.request('/trips', { authenticated: true })).rejects.toMatchObject({
        name: 'SessionExpiredError',
        message: 'Sua sessão expirou. Entre novamente para continuar.',
      })
      expect(onSessionCleared).toHaveBeenCalledWith('expired')
      unsubscribe()
    })

    it('401 sem refresh token para renovar também encerra a sessão', async () => {
      tokenStore.clear()
      const fetcher = vi.fn().mockResolvedValue(jsonResponse({ detail: 'x' }, 401))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      await expect(client.request('/trips', { authenticated: true })).rejects.toBeInstanceOf(SessionExpiredError)
      expect(fetcher).toHaveBeenCalledTimes(1)
    })

    it('no login o 401 continua sendo "E-mail ou senha inválidos."', async () => {
      const fetcher = vi.fn().mockResolvedValue(jsonResponse({ detail: 'x' }, 401))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      const error = await client.request('/auth/login', { method: 'POST', retryAfterRefresh: false }).catch((reason) => reason)

      expect(error).toBeInstanceOf(InvalidCredentialsError)
      if (!(error instanceof Error)) throw new Error('expected an Error')
      expect(error).not.toBeInstanceOf(SessionExpiredError)
      expect(error.message).toBe('E-mail ou senha inválidos.')
    })
  })

  describe('timeout por requisição', () => {
    const slowFetcher = (delayMs: number) => vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(jsonResponse({ ok: true })), delayMs)
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      })
    }))

    it('usa o timeout do cliente quando a chamada não define um', async () => {
      const client = new ApiClient('/api', slowFetcher(60) as unknown as typeof fetch, 10)
      await expect(client.request('/slow')).rejects.toBeInstanceOf(ApiUnavailableError)
    })

    it('deixa uma chamada lenta terminar quando ela pede um timeout maior', async () => {
      const client = new ApiClient('/api', slowFetcher(60) as unknown as typeof fetch, 10)
      await expect(client.request('/slow', { timeoutMs: 500 })).resolves.toEqual({ ok: true })
    })

    it('não repassa timeoutMs ao fetch', async () => {
      const fetcher = vi.fn().mockResolvedValue(jsonResponse({ ok: true }))
      await new ApiClient('/api', fetcher as typeof fetch).request('/x', { timeoutMs: 500 })
      expect(fetcher.mock.calls[0][1]).not.toHaveProperty('timeoutMs')
    })
  })

  it('mapeia indisponibilidade de rede para mensagem segura', async () => {
    const fetcher = vi.fn().mockRejectedValue(new TypeError('network down'))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/auth/login')).rejects.toBeInstanceOf(ApiUnavailableError)
  })

  it('mostra o detalhe do backend em 403, 422 e 503', async () => {
    const cases: Array<[number, unknown, string]> = [
      [403, { detail: 'Tenant suspenso' }, 'Tenant suspenso'],
      [403, { detail: 'O gestor não pode decidir a própria viagem' }, 'O gestor não pode decidir a própria viagem'],
      [422, { detail: [{ loc: ['body', 'email'], msg: 'campo obrigatório' }, { loc: ['query', 'page'], msg: 'inválido' }] }, 'email: campo obrigatório; page: inválido'],
      [503, { detail: 'Trilha de auditoria indisponível; a decisão não foi registrada' }, 'Trilha de auditoria indisponível; a decisão não foi registrada'],
    ]
    for (const [status, body, message] of cases) {
      const fetcher = vi.fn().mockResolvedValue(jsonResponse(body, status))
      const client = new ApiClient('/api', fetcher as typeof fetch)
      await expect(client.request('/private')).rejects.toMatchObject({ status, message })
    }
  })

  it('usa texto genérico quando 403, 422 ou 503 vêm sem detalhe', async () => {
    const cases: Array<[number, string]> = [
      [403, 'Você não tem permissão para realizar esta ação.'],
      [422, 'Confira os dados informados e tente novamente.'],
      [503, 'O serviço está temporariamente indisponível. Tente novamente em instantes.'],
    ]
    for (const [status, message] of cases) {
      const fetcher = vi.fn().mockResolvedValue(jsonResponse({}, status))
      const client = new ApiClient('/api', fetcher as typeof fetch)
      await expect(client.request('/private')).rejects.toMatchObject({ status, message })
    }
  })

  it('cancela uma requisição que excede o timeout', async () => {
    const fetcher = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    const client = new ApiClient('/api', fetcher as typeof fetch, 5)

    await expect(client.request('/slow')).rejects.toBeInstanceOf(ApiUnavailableError)
  })

  it('trata uma resposta de sucesso em formato inesperado', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('not-json', { status: 200 }))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/broken')).rejects.toMatchObject({
      status: 502,
      message: 'A API retornou uma resposta inesperada.',
    })
  })

  it('não força Content-Type JSON em envio multipart', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => jsonResponse({ ok: true }))
    const client = new ApiClient('/api', fetcher)
    const body = new FormData()
    body.append('file', new Blob(['nome,email'], { type: 'text/csv' }), 'usuarios.csv')

    await client.request('/users/import', { method: 'POST', body })
    await client.request('/other', { method: 'POST', body: JSON.stringify({ a: 1 }) })

    expect((fetcher.mock.calls[0][1]?.headers as Headers).has('Content-Type')).toBe(false)
    expect((fetcher.mock.calls[1][1]?.headers as Headers).get('Content-Type')).toBe('application/json')
  })

  it('trata 202 sem corpo como sucesso sem conteúdo', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 202 }))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/auth/password/forgot', { method: 'POST' })).resolves.toBeUndefined()
  })

  it('recusa uma role desconhecida e descarta os tokens', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'access', refresh_token: 'refresh' }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'user-1', name: 'Pessoa', email: 'pessoa@empresa.com.br', role: 'root',
        tenant_id: null, tenant_name: null,
      }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    await expect(service.login('superadmin', {
      email: 'pessoa@empresa.com.br', password: '123456',
    })).rejects.toThrow('perfil de acesso desconhecido')
    expect(tokenStore.hasSession()).toBe(false)
  })

  it('encerra primeiro a sessão local e revoga o refresh token no servidor', async () => {
    tokenStore.set({ accessToken: 'access-1', refreshToken: 'refresh-1' })
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    await service.logout()

    expect(tokenStore.hasSession()).toBe(false)
    expect(fetcher).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ refresh_token: 'refresh-1' }),
    }))
  })
})
