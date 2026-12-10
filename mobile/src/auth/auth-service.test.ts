import { ApiError, ApiUnavailableError, InvalidCredentialsError } from './errors'
import { HttpMobileAuthService } from './auth-service'
import type { MobileApiClient } from './api-client'
import type { AuthUser, SessionTokens, TokenStorage, UserProfileCache } from './types'
import { asyncUserCache } from './user-cache'

class MemoryTokenStorage implements TokenStorage {
  tokens: SessionTokens | null = { accessToken: 'access', refreshToken: 'refresh' }
  clear = jest.fn(async () => { this.tokens = null })
  async hydrate() {}
  async getAccessToken() { return this.tokens?.accessToken ?? null }
  async getRefreshToken() { return this.tokens?.refreshToken ?? null }
  async set(tokens: SessionTokens) { this.tokens = tokens }
  async rotate(tokens: SessionTokens) {
    if (this.tokens) this.tokens = { ...tokens }
  }
  async hasSession() { return this.tokens !== null }
  subscribeToClear() { return () => undefined }
}

const me = {
  id: 'user-1', name: 'Colaborador A', email: 'colaborador@empresaa.com',
  role: 'colaborador', tenant_id: 'tenant-a', tenant_name: 'Empresa A',
}

class MemoryProfileCache implements UserProfileCache {
  user: AuthUser | null = null
  async load() { return this.user }
  async save(user: AuthUser) { this.user = user }
  async clear() { this.user = null }
}

function serviceWith(request: jest.Mock, storage = new MemoryTokenStorage(), profile = new MemoryProfileCache()) {
  const api = { request } as unknown as MobileApiClient
  return { service: new HttpMobileAuthService(api, storage, profile), storage, profile }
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

describe('abrir o app sem rede', () => {
  const cached: AuthUser = {
    id: 'user-1', name: 'Colaborador A', email: 'colaborador@empresaa.com', role: 'colaborador',
    tenantId: 'tenant-a', tenantName: 'Empresa A', permissions: undefined,
  }

  it('guarda a identidade validada pela API', async () => {
    const { service, profile } = serviceWith(jest.fn().mockResolvedValue(me))

    await service.restoreSession()

    expect(profile.user).toMatchObject({ id: 'user-1', role: 'colaborador', tenantId: 'tenant-a' })
  })

  it('sem conexão, com sessão e identidade guardadas, abre offline sem apagar os tokens', async () => {
    const profile = new MemoryProfileCache()
    profile.user = cached
    const { service, storage } = serviceWith(jest.fn().mockRejectedValue(new ApiUnavailableError()), undefined, profile)

    await expect(service.restoreSession()).resolves.toEqual(cached)

    expect(storage.clear).not.toHaveBeenCalled()
    expect(storage.tokens).toEqual({ accessToken: 'access', refreshToken: 'refresh' })
  })

  it('com 5xx da API também abre com a identidade guardada', async () => {
    const profile = new MemoryProfileCache()
    profile.user = cached
    const { service } = serviceWith(jest.fn().mockRejectedValue(new ApiError('indisponível', 503)), undefined, profile)

    await expect(service.restoreSession()).resolves.toEqual(cached)
  })

  it('sem identidade guardada continua pedindo para tentar de novo', async () => {
    const { service } = serviceWith(jest.fn().mockRejectedValue(new ApiUnavailableError()))

    await expect(service.restoreSession()).rejects.toBeInstanceOf(ApiUnavailableError)
  })

  it('identidade guardada com escopo de tenant inválido não vale', async () => {
    const profile = new MemoryProfileCache()
    profile.user = { ...cached, tenantId: null }
    const { service } = serviceWith(jest.fn().mockRejectedValue(new ApiUnavailableError()), undefined, profile)

    await expect(service.restoreSession()).rejects.toBeInstanceOf(ApiUnavailableError)
  })

  it('sem tokens não usa a identidade guardada e a apaga', async () => {
    const profile = new MemoryProfileCache()
    profile.user = cached
    const storage = new MemoryTokenStorage()
    storage.tokens = null
    const { service } = serviceWith(jest.fn(), storage, profile)

    await expect(service.restoreSession()).resolves.toBeNull()

    expect(profile.user).toBeNull()
  })

  it('sessão recusada pelo servidor apaga tokens e identidade guardada', async () => {
    const profile = new MemoryProfileCache()
    profile.user = cached
    const { service } = serviceWith(jest.fn().mockRejectedValue(new InvalidCredentialsError()), undefined, profile)

    await expect(service.restoreSession()).resolves.toBeNull()

    expect(profile.user).toBeNull()
  })

  it('logout apaga a identidade guardada', async () => {
    const profile = new MemoryProfileCache()
    profile.user = cached
    const { service } = serviceWith(jest.fn().mockResolvedValue(undefined), undefined, profile)

    await service.logout()

    expect(profile.user).toBeNull()
  })

  it('login troca a identidade guardada pela da nova sessão', async () => {
    const profile = new MemoryProfileCache()
    profile.user = { ...cached, id: 'outra-pessoa' }
    const request = jest.fn()
      .mockResolvedValueOnce({ access_token: 'a', refresh_token: 'r' })
      .mockResolvedValueOnce(me)
    const { service } = serviceWith(request, undefined, profile)

    await service.login({ email: 'colaborador@empresaa.com', password: 'segredo', rememberMe: true })

    expect(profile.user).toMatchObject({ id: 'user-1' })
  })

  it('o cache em AsyncStorage guarda e devolve a identidade, ignorando dado corrompido', async () => {
    await asyncUserCache.save(cached)
    expect(await asyncUserCache.load()).toEqual(JSON.parse(JSON.stringify(cached)))

    await asyncUserCache.clear()
    expect(await asyncUserCache.load()).toBeNull()

    const AsyncStorage = jest.requireMock('@react-native-async-storage/async-storage').default
    await AsyncStorage.setItem('@credly/auth/user/v1', '{quebrado')
    expect(await asyncUserCache.load()).toBeNull()
    await AsyncStorage.setItem('@credly/auth/user/v1', JSON.stringify({ id: 1 }))
    expect(await asyncUserCache.load()).toBeNull()
  })
})
