import { ApiUnavailableError, InvalidCredentialsError } from './errors'
import { MobileApiClient } from './api-client'
import type { SessionTokens, TokenStorage } from './types'

class MemoryTokenStorage implements TokenStorage {
  tokens: SessionTokens | null = null
  listeners = new Set<() => void>()
  clear = jest.fn(async () => {
    const hadSession = this.tokens !== null
    this.tokens = null
    if (hadSession) this.listeners.forEach((listener) => listener())
  })
  async hydrate() {}
  async getAccessToken() { return this.tokens?.accessToken ?? null }
  async getRefreshToken() { return this.tokens?.refreshToken ?? null }
  async set(tokens: SessionTokens) { this.tokens = tokens }
  async setAccessToken(accessToken: string) {
    if (this.tokens) this.tokens = { ...this.tokens, accessToken }
  }
  async hasSession() { return this.tokens !== null }
  subscribeToClear(listener: () => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('MobileApiClient', () => {
  it('anexa o Bearer, renova após 401 e repete somente uma vez', async () => {
    const storage = new MemoryTokenStorage()
    storage.tokens = { accessToken: 'expired', refreshToken: 'refresh' }
    const fetcher = jest.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed' }))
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
        return jsonResponse({ access_token: 'renewed' })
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
        .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed' }))
        .mockResolvedValueOnce(jsonResponse({ ok: true }))
      const client = new MobileApiClient('http://api.test', storage, fetcher)

      await expect(client.request('/private', { authenticated: true })).rejects.toBeInstanceOf(ApiUnavailableError)
      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      expect(JSON.parse(fetcher.mock.calls[3][1].body)).toEqual({ refresh_token: 'refresh' })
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
