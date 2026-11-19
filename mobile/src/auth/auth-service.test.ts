import { ApiError, ApiUnavailableError, InvalidCredentialsError } from './errors'
import { HttpMobileAuthService } from './auth-service'
import type { MobileApiClient } from './api-client'
import type { SessionTokens, TokenStorage } from './types'

class MemoryTokenStorage implements TokenStorage {
  tokens: SessionTokens | null = { accessToken: 'access', refreshToken: 'refresh' }
  clear = jest.fn(async () => { this.tokens = null })
  async hydrate() {}
  async getAccessToken() { return this.tokens?.accessToken ?? null }
  async getRefreshToken() { return this.tokens?.refreshToken ?? null }
  async set(tokens: SessionTokens) { this.tokens = tokens }
  async setAccessToken(accessToken: string) {
    if (this.tokens) this.tokens = { ...this.tokens, accessToken }
  }
  async hasSession() { return this.tokens !== null }
  subscribeToClear() { return () => undefined }
}

const me = {
  id: 'user-1', name: 'Colaborador A', email: 'colaborador@empresaa.com',
  role: 'colaborador', tenant_id: 'tenant-a', tenant_name: 'Empresa A',
}

function serviceWith(request: jest.Mock, storage = new MemoryTokenStorage()) {
  const api = { request } as unknown as MobileApiClient
  return { service: new HttpMobileAuthService(api, storage), storage }
}

describe('restoreSession', () => {
  it('devolve o usuário quando /auth/me responde', async () => {
    const { service } = serviceWith(jest.fn().mockResolvedValue(me))
    await expect(service.restoreSession()).resolves.toMatchObject({ id: 'user-1', role: 'colaborador' })
  })

  it('devolve null sem sessão salva', async () => {
    const storage = new MemoryTokenStorage()
    storage.tokens = null
    const { service } = serviceWith(jest.fn(), storage)
    await expect(service.restoreSession()).resolves.toBeNull()
  })

  // Regressão (revisão M1): abrir o app sem conectividade apagava os tokens do SecureStore.
  it('sem conexão rejeita e mantém os tokens para tentar de novo', async () => {
    const { service, storage } = serviceWith(jest.fn().mockRejectedValue(new ApiUnavailableError()))

    await expect(service.restoreSession()).rejects.toBeInstanceOf(ApiUnavailableError)

    expect(storage.clear).not.toHaveBeenCalled()
    expect(storage.tokens).toEqual({ accessToken: 'access', refreshToken: 'refresh' })
  })

  it.each([500, 502, 503])('com %i da API rejeita e mantém os tokens', async (status) => {
    const { service, storage } = serviceWith(jest.fn().mockRejectedValue(new ApiError('indisponível', status)))

    await expect(service.restoreSession()).rejects.toMatchObject({ status })

    expect(storage.clear).not.toHaveBeenCalled()
    expect(await storage.hasSession()).toBe(true)
  })

  it('apaga os tokens e devolve null quando o servidor recusa a sessão', async () => {
    const { service, storage } = serviceWith(jest.fn().mockRejectedValue(new InvalidCredentialsError()))

    await expect(service.restoreSession()).resolves.toBeNull()

    expect(storage.clear).toHaveBeenCalledTimes(1)
    expect(await storage.hasSession()).toBe(false)
  })

  it('apaga os tokens quando a API devolve um perfil que o app não reconhece', async () => {
    const { service, storage } = serviceWith(jest.fn().mockResolvedValue({ ...me, role: 'root' }))

    await expect(service.restoreSession()).resolves.toBeNull()

    expect(storage.clear).toHaveBeenCalledTimes(1)
  })
})
