import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, ApiUnavailableError, InvalidCredentialsError, SessionExpiredError } from './auth-errors'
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
        access_token: 'access-1', token_type: 'bearer', expires_in: 1800,
      }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'user-1', name: 'Admin A', email: 'admin@empresaa.com', role: 'admin',
        tenant_id: 'tenant-a', tenant_name: 'Empresa A',
      }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    const result = await service.login('adminFinance', {
      email: 'ADMIN@EMPRESAA.COM', password: '123456', tenantCnpj: '00000000000000',
    })

    expect(fetcher).toHaveBeenNthCalledWith(1, '/api/auth/browser/login', expect.objectContaining({ method: 'POST' }))
    const loginBody = JSON.parse(String(fetcher.mock.calls[0][1]?.body))
    expect(loginBody).toEqual({
      email: 'admin@empresaa.com', password: '123456', tenant_cnpj: '00000000000000', remember_me: false,
    })
    const meHeaders = fetcher.mock.calls[1][1]?.headers as Headers
    expect(meHeaders.get('Authorization')).toBe('Bearer access-1')
    expect(result.user).toMatchObject({ role: 'admin', tenantName: 'Empresa A' })
    expect(tokenStore.hasSession()).toBe(true)
    expect(localStorage.getItem('credly:auth:tokens:v1')).toBeNull()
  })

  it.each([true, false])('login envia remember_me=%s e não guarda token nenhum no Web Storage', async (rememberMe) => {
    localStorage.clear()
    sessionStorage.clear()
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'access-1', token_type: 'bearer', expires_in: 300 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'user-1', name: 'Admin A', email: 'admin@empresaa.com', role: 'admin',
        tenant_id: 'tenant-a', tenant_name: 'Empresa A',
      }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    await service.login('adminFinance', { email: 'admin@empresaa.com', password: '123456', rememberMe })

    // Quem decide entre cookie persistente e de sessão é o servidor, a partir deste campo.
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({ remember_me: rememberMe })
    expect(localStorage.length + sessionStorage.length).toBe(0)
  })

  it('o login ignora um refresh_token que venha no corpo: nunca vai para o Web Storage', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'access-1', refresh_token: 'nao-deveria-vir', token_type: 'bearer', expires_in: 300 }))
      .mockResolvedValueOnce(jsonResponse({
        id: 'user-1', name: 'Admin A', email: 'admin@empresaa.com', role: 'admin',
        tenant_id: 'tenant-a', tenant_name: 'Empresa A',
      }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    await service.login('adminFinance', { email: 'admin@empresaa.com', password: '123456', rememberMe: true })

    expect(localStorage.length + sessionStorage.length).toBe(0)
  })

  it('renova o token após 401 e repete a requisição uma única vez', async () => {
    tokenStore.set({ accessToken: 'expired' })
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'Token inválido' }, 401))
      .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed', token_type: 'bearer', expires_in: 1800 }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })

    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(fetcher.mock.calls[1][0]).toBe('/api/auth/browser/refresh')
    expect((fetcher.mock.calls[2][1]?.headers as Headers).get('Authorization')).toBe('Bearer renewed')
  })

  it('compartilha um único refresh entre requisições simultâneas', async () => {
    tokenStore.set({ accessToken: 'expired' })
    let refreshCalls = 0
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/browser/refresh')) {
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
    tokenStore.set({ accessToken: 'expired' })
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
    tokenStore.set({ accessToken: 'expired' })
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: 'recusado' }, status))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/private', { authenticated: true })).rejects.toBeTruthy()

    expect(tokenStore.hasSession()).toBe(false)
  })

  // Regressão (revisão M1): uma falha transitória no refresh apagava o refresh token de 7 dias.
  describe('falha transitória no refresh', () => {
    it('mantém a sessão quando a rede cai durante o refresh', async () => {
      tokenStore.set({ accessToken: 'a1' })
      const onSessionCleared = vi.fn()
      const unsubscribe = tokenStore.subscribeToClear(onSessionCleared)
      const fetcher = vi.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockRejectedValueOnce(new TypeError('offline'))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      await expect(client.request('/trips', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)

      expect(tokenStore.hasSession()).toBe(true)
      expect(onSessionCleared).not.toHaveBeenCalled()
      unsubscribe()
    })

    it('mantém a sessão quando o refresh estoura o timeout', async () => {
      tokenStore.set({ accessToken: 'a1' })
      const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).endsWith('/auth/browser/refresh')) return Promise.resolve(jsonResponse({ detail: 'x' }, 401))
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        })
      })
      const client = new ApiClient('/api', fetcher as typeof fetch, 20)

      await expect(client.request('/trips', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)

      expect(tokenStore.hasSession()).toBe(true)
    })

    it.each([500, 502, 503, 429])('mantém a sessão quando o refresh responde %i', async (status) => {
      tokenStore.set({ accessToken: 'a1' })
      const fetcher = vi.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockResolvedValueOnce(jsonResponse({ detail: 'Autenticação indisponível' }, status))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      await expect(client.request('/trips', { authenticated: true })).rejects.toMatchObject({ status })

      expect(tokenStore.hasSession()).toBe(true)
    })

    it('a chamada seguinte renova de novo quando a rede volta (o cookie segue válido)', async () => {
      tokenStore.set({ accessToken: 'a1' })
      const fetcher = vi.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockRejectedValueOnce(new TypeError('offline'))
        .mockResolvedValueOnce(jsonResponse({ detail: 'x' }, 401))
        .mockResolvedValueOnce(jsonResponse({ access_token: 'a2' }))
        .mockResolvedValueOnce(jsonResponse({ ok: true }))
      const client = new ApiClient('/api', fetcher as typeof fetch)

      await expect(client.request('/trips', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)
      await expect(client.request('/trips', { authenticated: true })).resolves.toEqual({ ok: true })

      expect(fetcher.mock.calls[3][0]).toBe('/api/auth/browser/refresh')
      expect(fetcher.mock.calls[3][1]?.body).toBeUndefined()
      expect(tokenStore.getAccessToken()).toBe('a2')
    })
  })

  // Regressão (revisão M5): um segundo 401, depois de o refresh dar certo, virava "E-mail ou senha
  // inválidos." e deixava a sessão morta aberta.
  describe('401 autenticado que sobrevive ao refresh', () => {
    it('encerra a sessão e diz que ela expirou, sem a mensagem do login', async () => {
      tokenStore.set({ accessToken: 'a1' })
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
      tokenStore.set({ accessToken: 'a1' })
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
      .mockResolvedValueOnce(jsonResponse({ access_token: 'access', token_type: 'bearer', expires_in: 300 }))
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

  it('encerra primeiro a sessão local e revoga a sessão no servidor pelo cookie, com o token CSRF', async () => {
    document.cookie = 'credly_csrf=csrf-1; Path=/'
    tokenStore.set({ accessToken: 'access-1' })
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    const service = new HttpAuthService(new ApiClient('/api', fetcher as typeof fetch))

    await service.logout()

    expect(tokenStore.hasSession()).toBe(false)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toBe('/api/auth/browser/refresh')
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: 'DELETE' })
    expect(fetcher.mock.calls[0][1]?.body).toBeUndefined()
    expect((fetcher.mock.calls[0][1]?.headers as Headers).get('X-CSRF-Token')).toBe('csrf-1')
    document.cookie = 'credly_csrf=; Max-Age=0; Path=/'
  })

  it('sair de uma sessão de demonstração não chama a API', async () => {
    tokenStore.set({ accessToken: 'demo-access-token', demoUser: '{}' })
    const fetcher = vi.fn()
    const service = new HttpAuthService(new ApiClient('/api', fetcher as unknown as typeof fetch))

    await service.logout()

    expect(fetcher).not.toHaveBeenCalled()
    expect(tokenStore.hasSession()).toBe(false)
  })
})

describe('erros novos da API chegam ao usuário com texto útil', () => {
  const client = (response: Response) => new ApiClient('/api', vi.fn().mockResolvedValue(response) as unknown as typeof fetch)

  it('429 com Retry-After diz quanto esperar', async () => {
    const error = await client(jsonResponse({ detail: 'Muitas tentativas. Tente novamente mais tarde.' }, 429, { 'Retry-After': '90' }))
      .request('/auth/browser/login', { method: 'POST', retryAfterRefresh: false })
      .catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 429, retryAfter: 90, message: 'Muitas tentativas. Aguarde 2 minutos e tente novamente.' })
  })

  it('429 sem Retry-After não inventa um tempo', async () => {
    await expect(client(jsonResponse({ detail: 'x' }, 429)).request('/x')).rejects.toThrow('Aguarde um pouco')
  })

  it.each([
    [409, 'Comprovante duplicado'],
    [409, 'Comprovante já vinculado a outra despesa'],
    [422, 'Data da despesa não pode estar no futuro'],
    [422, 'Nota não encontrada no armazenamento'],
    [422, 'Arquivo inválido: o conteúdo não é uma imagem ou PDF'],
  ])('%s repassa o detail da API: %s', async (status, detail) => {
    await expect(client(jsonResponse({ detail }, status)).request('/x', { authenticated: false })).rejects.toThrow(detail)
  })

  it('expõe o código estável do erro de negócio, do corpo ou do cabeçalho X-Error-Code', async () => {
    const body = { detail: 'Há despesa com correção manual ou alerta antifraude sem decisão do gestor', code: 'decisao_despesa_pendente' }
    const fromBody = await client(jsonResponse(body, 409)).request('/x', { authenticated: false }).catch((error: unknown) => error)
    expect(fromBody).toMatchObject({ status: 409, code: 'decisao_despesa_pendente' })

    const headerOnly = new Response(JSON.stringify({ detail: 'Comprovante duplicado' }), {
      status: 409, headers: { 'Content-Type': 'application/json', 'X-Error-Code': 'comprovante_duplicado' },
    })
    const fromHeader = await client(headerOnly).request('/x', { authenticated: false }).catch((error: unknown) => error)
    expect(fromHeader).toMatchObject({ status: 409, code: 'comprovante_duplicado', message: 'Comprovante duplicado' })

    // Servidor antigo: sem código, o erro continua como era.
    const legacy = await client(jsonResponse({ detail: 'Há despesa rejeitada' }, 409)).request('/x', { authenticated: false }).catch((error: unknown) => error)
    expect((legacy as { code?: string }).code).toBeUndefined()
    expect((legacy as Error).message).toBe('Há despesa rejeitada')
  })

  it('download devolve o arquivo com o nome do Content-Disposition', async () => {
    const response = new Response('a;b\n1;2\n', {
      status: 200,
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="despesas-aprovadas-2026-11-01-2026-11-30.csv"' },
    })
    tokenStore.set({ accessToken: 'access-1' })
    const fetcher = vi.fn().mockResolvedValue(response)

    const file = await new ApiClient('/api', fetcher as unknown as typeof fetch)
      .download('/payments/accounting-export?start_date=2026-11-01', { authenticated: true })

    expect(file.filename).toBe('despesas-aprovadas-2026-11-01-2026-11-30.csv')
    expect(file.contentType).toContain('text/csv')
    expect(await file.blob.text()).toBe('a;b\n1;2\n')
    expect((fetcher.mock.calls[0][1]?.headers as Headers).get('Authorization')).toBe('Bearer access-1')
  })

  it('download repassa o erro da API em vez de entregar um arquivo', async () => {
    tokenStore.set({ accessToken: 'access-1' })
    await expect(client(jsonResponse({ detail: 'Período inválido' }, 422)).download('/payments/accounting-export', { authenticated: true }))
      .rejects.toMatchObject({ status: 422, message: 'Período inválido' })
  })
})
