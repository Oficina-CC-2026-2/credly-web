import { InvalidCredentialsError } from './errors'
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
})

it('encerra sessão se o token renovado também receber 401, sem loop', async () => {
  const storage = new MemoryTokenStorage()
  storage.tokens = { accessToken: 'old', refreshToken: 'refresh' }
  const fetcher = jest.fn().mockResolvedValueOnce(jsonResponse({}, 401)).mockResolvedValueOnce(jsonResponse({ access_token: 'new' })).mockResolvedValueOnce(jsonResponse({}, 401))
  await expect(new MobileApiClient('http://api.test', storage, fetcher).request('/private', { authenticated: true })).rejects.toThrow('sessão expirou')
  expect(fetcher).toHaveBeenCalledTimes(3)
  expect(await storage.hasSession()).toBe(false)
})
it('preserva sessão quando refresh falha por rede', async () => {
  const storage = new MemoryTokenStorage()
  storage.tokens = { accessToken: 'old', refreshToken: 'refresh' }
  const fetcher = jest.fn().mockResolvedValueOnce(jsonResponse({}, 401)).mockRejectedValueOnce(new Error('network'))
  await expect(new MobileApiClient('http://api.test', storage, fetcher).request('/private', { authenticated: true })).rejects.toThrow('conexão')
  expect(await storage.hasSession()).toBe(true)
  expect(storage.clear).not.toHaveBeenCalled()
})
it('permite refresh após falha temporária e normaliza URL base', async () => {
  const storage = new MemoryTokenStorage()
  storage.tokens = { accessToken: 'old', refreshToken: 'refresh' }
  const fetcher = jest.fn().mockResolvedValueOnce(jsonResponse({}, 401)).mockResolvedValueOnce(jsonResponse({}, 503)).mockResolvedValueOnce(jsonResponse({}, 401)).mockResolvedValueOnce(jsonResponse({ access_token: 'new' })).mockResolvedValueOnce(jsonResponse({ ok: true }))
  const client = new MobileApiClient('http://api.test/', storage, fetcher)
  await expect(client.request('/private', { authenticated: true })).rejects.toThrow('indisponível')
  await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
  expect(fetcher.mock.calls[0][0]).toBe('http://api.test/private')
})
