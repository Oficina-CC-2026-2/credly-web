import { ApiUnavailableError, InvalidCredentialsError } from './errors'
import { MobileApiClient, validateApiBaseUrl } from './api-client'
import { initialTokens, jsonResponse, MemoryTokenStorage, rotatingServer } from '../test/auth-server'
import type { SessionTokens } from './types'

describe('MobileApiClient', () => {
  it('anexa o Bearer, renova após 401 e repete somente uma vez', async () => {
    const storage = new MemoryTokenStorage()
    storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
    const fetcher = jest.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed', refresh_token: 'refresh-2' }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
    const client = new MobileApiClient('http://api.test', storage, fetcher)

    await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(fetcher.mock.calls[1][0]).toBe('http://api.test/auth/refresh')
    expect((fetcher.mock.calls[2][1].headers as Headers).get('Authorization')).toBe('Bearer renewed')
  })

  it('compartilha um único refresh entre respostas 401 simultâneas', async () => {
    const storage = new MemoryTokenStorage()
    storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
    let refreshCalls = 0
    const fetcher = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/auth/refresh')) {
        refreshCalls += 1
        await Promise.resolve()
        return jsonResponse({ access_token: 'renewed', refresh_token: 'refresh-2' })
      }
      const authorization = (init?.headers as Headers | undefined)?.get('Authorization')
      return authorization === 'Bearer expired'
        ? jsonResponse({ detail: 'expired' }, 401)
        : jsonResponse({ ok: true })
    })
    const client = new MobileApiClient('http://api.test', storage, fetcher)

    await expect(Promise.all([
      client.request('/one', { authenticated: true }),
      client.request('/two', { authenticated: true }),
    ])).resolves.toEqual([{ ok: true }, { ok: true }])
    expect(refreshCalls).toBe(1)
    expect(storage.tokens).toEqual({ accessToken: 'renewed', refreshToken: 'refresh-2' })
  })

  it('limpa a sessão quando o refresh expira', async () => {
    const storage = new MemoryTokenStorage()
    storage.tokens = { accessToken: 'expired', refreshToken: 'expired-refresh' }
    const fetcher = jest.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: 'invalid' }, 401))
    const client = new MobileApiClient('http://api.test', storage, fetcher)

    await expect(client.request('/private', { authenticated: true }))
      .rejects.toBeInstanceOf(InvalidCredentialsError)
    expect(storage.clear).toHaveBeenCalledTimes(1)
    expect(storage.rotate).not.toHaveBeenCalled()
    expect(await storage.hasSession()).toBe(false)
  })

  it.each([400, 403])('limpa a sessão quando o refresh responde %i', async (status) => {
    const storage = new MemoryTokenStorage()
    storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
    const fetcher = jest.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: 'recusado' }, status))
    const client = new MobileApiClient('http://api.test', storage, fetcher)

    await expect(client.request('/private', { authenticated: true })).rejects.toMatchObject({ status })
    expect(storage.clear).toHaveBeenCalledTimes(1)
    expect(await storage.hasSession()).toBe(false)
  })

  // Regressão (revisão M1): sem conexão, a falha do refresh apagava os tokens do SecureStore.
  describe('falha transitória no refresh', () => {
    it('mantém os tokens quando a rede cai durante o refresh', async () => {
      const storage = new MemoryTokenStorage()
      storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
      const fetcher = jest.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
        .mockRejectedValueOnce(new TypeError('offline'))
      const client = new MobileApiClient('http://api.test', storage, fetcher)

      await expect(client.request('/private', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)
      expect(storage.clear).not.toHaveBeenCalled()
      expect(storage.tokens).toEqual({ accessToken: 'expired', refreshToken: 'refresh' })
    })

    it.each([500, 502, 503, 429])('mantém os tokens quando o refresh responde %i', async (status) => {
      const storage = new MemoryTokenStorage()
      storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
      const fetcher = jest.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
        .mockResolvedValueOnce(jsonResponse({ detail: 'Autenticação indisponível' }, status))
      const client = new MobileApiClient('http://api.test', storage, fetcher)

      await expect(client.request('/private', { authenticated: true })).rejects.toMatchObject({ status })
      expect(storage.clear).not.toHaveBeenCalled()
      expect(await storage.hasSession()).toBe(true)
    })

    it('a chamada seguinte renova com o mesmo refresh token quando a rede volta', async () => {
      const storage = new MemoryTokenStorage()
      storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
      const fetcher = jest.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
        .mockRejectedValueOnce(new TypeError('offline'))
        .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
        .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed', refresh_token: 'refresh-2' }))
        .mockResolvedValueOnce(jsonResponse({ ok: true }))
      const client = new MobileApiClient('http://api.test', storage, fetcher)

      await expect(client.request('/private', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)
      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      expect(JSON.parse(fetcher.mock.calls[3][1].body)).toEqual({ refresh_token: 'refresh' })
      expect(storage.tokens).toEqual({ accessToken: 'renewed', refreshToken: 'refresh-2' })
    })

    it('não troca nenhum token quando a rede cai durante o refresh', async () => {
      const storage = new MemoryTokenStorage()
      storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
      const fetcher = jest.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
        .mockRejectedValueOnce(new TypeError('offline'))
      const client = new MobileApiClient('http://api.test', storage, fetcher)

      await expect(client.request('/private', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)
      expect(storage.rotate).not.toHaveBeenCalled()
      expect(storage.tokens).toEqual({ accessToken: 'expired', refreshToken: 'refresh' })
    })
  })

  // Regressão (rotação do refresh no servidor): o app ignorava o refresh novo e, na segunda
  // renovação, reapresentava um token já trocado, o que derrubava a sessão.
  describe('rotação do refresh token', () => {
    it('grava o par novo e a segunda renovação apresenta o refresh novo, não o antigo', async () => {
      const server = rotatingServer()
      const storage = new MemoryTokenStorage()
      storage.tokens = { ...initialTokens }
      const client = new MobileApiClient('http://api.test', storage, server.fetcher)

      server.expireAccess()
      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      expect(storage.tokens).toEqual({ accessToken: 'access-1', refreshToken: 'refresh-1' })
      expect(storage.rotate).toHaveBeenCalledTimes(1)

      server.expireAccess()
      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      expect(server.refreshesSeen).toEqual(['refresh-0', 'refresh-1'])
      expect(server.revoked).toBe(false)
      expect(storage.tokens).toEqual({ accessToken: 'access-2', refreshToken: 'refresh-2' })
      expect(storage.clear).not.toHaveBeenCalled()
    })

    it('várias requisições recebendo 401 ao mesmo tempo gastam um único refresh', async () => {
      const server = rotatingServer()
      const storage = new MemoryTokenStorage()
      storage.tokens = { ...initialTokens }
      const client = new MobileApiClient('http://api.test', storage, server.fetcher)
      server.expireAccess()

      const results = await Promise.all(
        Array.from({ length: 6 }, (_, index) => client.request(`/private/${index}`, { authenticated: true })),
      )

      expect(results).toEqual(Array(6).fill({ ok: true }))
      expect(server.refreshesSeen).toEqual(['refresh-0'])
      expect(server.revoked).toBe(false)
      expect(storage.tokens).toEqual({ accessToken: 'access-1', refreshToken: 'refresh-1' })
    })

    // Reapresentar o refresh antigo derruba a sessão: quem já tinha saído com o access antigo
    // não pode disparar outra renovação quando o 401 chega depois que o par foi trocado.
    it('requisição cujo 401 chega depois da renovação reaproveita o par novo, sem outro refresh', async () => {
      const storage = new MemoryTokenStorage()
      storage.tokens = { ...initialTokens }
      const fetcher = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/auth/refresh')) throw new Error('não deveria renovar de novo')
        const authorization = (init?.headers as Headers | undefined)?.get('Authorization')
        if (authorization === 'Bearer access-0') {
          // Outra requisição já renovou enquanto esta esperava a resposta.
          storage.tokens = { accessToken: 'access-1', refreshToken: 'refresh-1' }
          return jsonResponse({ detail: 'expired' }, 401)
        }
        return jsonResponse({ ok: true })
      })
      const client = new MobileApiClient('http://api.test', storage, fetcher)

      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      expect(fetcher).toHaveBeenCalledTimes(2)
      expect((fetcher.mock.calls[1]![1]!.headers as Headers).get('Authorization')).toBe('Bearer access-1')
    })

    it('não renova quando outra renovação termina entre o 401 e o início desta', async () => {
      const storage = new MemoryTokenStorage()
      storage.tokens = { ...initialTokens }
      let accessReads = 0
      const readAccess = storage.getAccessToken.bind(storage)
      storage.getAccessToken = async () => {
        accessReads += 1
        // 1ª leitura: cabeçalho; 2ª: checagem depois do 401; 3ª: já dentro desta renovação.
        if (accessReads === 3) storage.tokens = { accessToken: 'access-1', refreshToken: 'refresh-1' }
        return readAccess()
      }
      const fetcher = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/auth/refresh')) throw new Error('não deveria renovar de novo')
        const authorization = (init?.headers as Headers | undefined)?.get('Authorization')
        return authorization === 'Bearer access-0' ? jsonResponse({ detail: 'expired' }, 401) : jsonResponse({ ok: true })
      })
      const client = new MobileApiClient('http://api.test', storage, fetcher)

      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      expect(fetcher).toHaveBeenCalledTimes(2)
      expect(storage.tokens).toEqual({ accessToken: 'access-1', refreshToken: 'refresh-1' })
    })

    it('falha do keystore ao gravar o par não derruba a requisição nem perde o refresh novo', async () => {
      const server = rotatingServer()
      const storage = new MemoryTokenStorage()
      storage.tokens = { ...initialTokens }
      // Como o SecureTokenStore: o par novo entra na memória e só a persistência falha.
      storage.rotate.mockImplementation(async (tokens: SessionTokens) => {
        storage.tokens = { ...tokens }
        throw new Error('keystore indisponível')
      })
      const client = new MobileApiClient('http://api.test', storage, server.fetcher)

      server.expireAccess()
      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      server.expireAccess()
      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })

      expect(server.refreshesSeen).toEqual(['refresh-0', 'refresh-1'])
      expect(server.revoked).toBe(false)
      expect(storage.clear).not.toHaveBeenCalled()
    })

    it('servidor sem rotação (resposta sem refresh_token) mantém o refresh atual', async () => {
      const storage = new MemoryTokenStorage()
      storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
      const fetcher = jest.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
        .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed' }))
        .mockResolvedValueOnce(jsonResponse({ ok: true }))
      const client = new MobileApiClient('http://api.test', storage, fetcher)

      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      expect(storage.tokens).toEqual({ accessToken: 'renewed', refreshToken: 'refresh' })
    })

    it('resposta de refresh sem access_token é erro e não derruba a sessão', async () => {
      const storage = new MemoryTokenStorage()
      storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
      const fetcher = jest.fn()
        .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
        .mockResolvedValueOnce(jsonResponse({ refresh_token: 'refresh-2' }))
      const client = new MobileApiClient('http://api.test', storage, fetcher)

      await expect(client.request('/private', { authenticated: true })).rejects.toMatchObject({ status: 502 })
      expect(storage.clear).not.toHaveBeenCalled()
      expect(storage.tokens).toEqual({ accessToken: 'expired', refreshToken: 'refresh' })
    })

    it('refresh recusado pelo servidor (token já trocado) encerra a sessão local', async () => {
      const server = rotatingServer()
      const storage = new MemoryTokenStorage()
      storage.tokens = { accessToken: 'access-0', refreshToken: 'refresh-velho' }
      const client = new MobileApiClient('http://api.test', storage, server.fetcher)
      server.expireAccess()

      await expect(client.request('/private', { authenticated: true })).rejects.toBeInstanceOf(InvalidCredentialsError)
      expect(storage.clear).toHaveBeenCalledTimes(1)
      expect(await storage.hasSession()).toBe(false)
    })
  })

  it('mostra o detalhe do backend em 403, 422 e 503', async () => {
    const cases: Array<[number, unknown, string]> = [
      [403, { detail: 'Tenant suspenso' }, 'Tenant suspenso'],
      [422, { detail: [{ loc: ['body', 'amount'], msg: 'deve ser maior que zero' }] }, 'amount: deve ser maior que zero'],
      [503, { detail: 'Resultado do OCR indisponível' }, 'Resultado do OCR indisponível'],
    ]
    for (const [status, body, message] of cases) {
      const fetcher = jest.fn().mockResolvedValue(jsonResponse(body, status))
      const client = new MobileApiClient('http://api.test', new MemoryTokenStorage(), fetcher)
      await expect(client.request('/private')).rejects.toMatchObject({ status, message })
    }
  })

  it('usa texto genérico quando o erro vem sem detalhe', async () => {
    const fetcher = jest.fn().mockResolvedValue(jsonResponse({}, 422))
    const client = new MobileApiClient('http://api.test', new MemoryTokenStorage(), fetcher)
    await expect(client.request('/private')).rejects.toMatchObject({
      message: 'Confira os dados informados e tente novamente.',
    })
  })
})

describe('validateApiBaseUrl (HTTPS fora do desenvolvimento)', () => {
  it('em release recusa http, inclusive localhost e o padrão do emulador', () => {
    for (const url of ['http://api.credly.com', 'http://localhost:8000', 'http://10.0.2.2:8000', 'HTTP://api.credly.com']) {
      expect(() => validateApiBaseUrl(url, false)).toThrow('Builds de release exigem EXPO_PUBLIC_API_BASE_URL com HTTPS.')
    }
  })

  it('em release exige a URL: não existe padrão http escondido', () => {
    expect(() => validateApiBaseUrl(undefined, false)).toThrow('EXPO_PUBLIC_API_BASE_URL é obrigatória em builds de release.')
    expect(() => validateApiBaseUrl('   ', false)).toThrow('EXPO_PUBLIC_API_BASE_URL é obrigatória em builds de release.')
  })

  it('em release aceita https e tira a barra final', () => {
    expect(validateApiBaseUrl('https://homolog.credly.com/api/', false)).toBe('https://homolog.credly.com/api')
    expect(validateApiBaseUrl('https://api.credly.com', false)).toBe('https://api.credly.com')
  })

  it('recusa valores que não são URL ou usam outro protocolo, em qualquer modo', () => {
    expect(() => validateApiBaseUrl('api.credly.com', false)).toThrow('deve ser uma URL válida')
    expect(() => validateApiBaseUrl('api.credly.com', true)).toThrow('deve ser uma URL válida')
    expect(() => validateApiBaseUrl('ftp://api.credly.com', true)).toThrow('deve usar HTTP ou HTTPS')
    expect(() => validateApiBaseUrl('javascript:alert(1)', true)).toThrow('deve usar HTTP ou HTTPS')
  })

  it('em desenvolvimento aceita http e usa o endereço do emulador Android sem configuração', () => {
    expect(validateApiBaseUrl('http://192.168.0.10:8000', true)).toBe('http://192.168.0.10:8000')
    expect(validateApiBaseUrl(undefined, true)).toBe('http://10.0.2.2:8000')
    expect(validateApiBaseUrl('', true)).toBe('http://10.0.2.2:8000')
  })

  it('o cliente só reclama no primeiro uso, sem derrubar o app na abertura, e não chama a rede', async () => {
    const fetcher = jest.fn()
    const client = new MobileApiClient('http://api.credly.com', new MemoryTokenStorage(), fetcher, 10_000, false)

    await expect(client.request('/auth/login')).rejects.toThrow('Builds de release exigem EXPO_PUBLIC_API_BASE_URL com HTTPS.')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('o mesmo endereço http funciona em desenvolvimento', async () => {
    const fetcher = jest.fn().mockResolvedValue(jsonResponse({ ok: true }))
    const client = new MobileApiClient('http://api.credly.com', new MemoryTokenStorage(), fetcher, 10_000, true)

    await expect(client.request('/ping')).resolves.toEqual({ ok: true })
    expect(fetcher.mock.calls[0][0]).toBe('http://api.credly.com/ping')
  })
})
