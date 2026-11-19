import { beforeEach, describe, expect, it, vi } from 'vitest'

const REFRESH_KEY = 'credly:auth:refresh:v1'
const LEGACY_KEY = 'credly:auth:tokens:v1'

// O módulo lê o storage ao ser carregado: recarregá-lo simula recarregar a página.
async function loadTokenStore() {
  vi.resetModules()
  return (await import('./token-store')).tokenStore
}

function valuesOf(storage: Storage) {
  return Array.from({ length: storage.length }, (_, index) => storage.getItem(storage.key(index)!))
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('token-store: access em memória, refresh persistido', () => {
  it('com "Manter-me conectado" persiste só o refresh token, no localStorage', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'access-1', refreshToken: 'refresh-1', rememberMe: true })

    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
    expect(valuesOf(localStorage)).toEqual(['refresh-1'])
    expect(valuesOf(sessionStorage)).toEqual([])
  })

  it('sem "Manter-me conectado" o refresh token vai para o sessionStorage e nunca para o localStorage', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'access-1', refreshToken: 'refresh-1', rememberMe: false })

    expect(sessionStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
    expect(valuesOf(sessionStorage)).toEqual(['refresh-1'])
    expect(valuesOf(localStorage)).toEqual([])
  })

  it('sem informar a preferência assume a opção mais restrita (sessionStorage)', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'access-1', refreshToken: 'refresh-1' })

    expect(valuesOf(localStorage)).toEqual([])
    expect(valuesOf(sessionStorage)).toEqual(['refresh-1'])
  })

  it('o access token nunca vai para nenhum storage', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'access-1', refreshToken: 'refresh-1', rememberMe: true })
    store.setAccessToken('access-2')

    expect([...valuesOf(localStorage), ...valuesOf(sessionStorage)]).toEqual(['refresh-1'])
  })

  it.each([
    ['localStorage', true],
    ['sessionStorage', false],
  ])('após recarregar, a sessão continua com o refresh guardado no %s e sem access token', async (_name, rememberMe) => {
    const before = await loadTokenStore()
    before.set({ accessToken: 'access-1', refreshToken: 'refresh-1', rememberMe })

    const reloaded = await loadTokenStore()
    expect(reloaded.hasSession()).toBe(true)
    expect(reloaded.getRefreshToken()).toBe('refresh-1')
    expect(reloaded.getAccessToken()).toBeNull()
  })

  it('um novo login com a preferência trocada não deixa cópia no outro storage', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'a', refreshToken: 'refresh-1', rememberMe: true })
    store.set({ accessToken: 'b', refreshToken: 'refresh-2', rememberMe: false })

    expect(valuesOf(localStorage)).toEqual([])
    expect(valuesOf(sessionStorage)).toEqual(['refresh-2'])
  })

  it.each([
    ['localStorage', true],
    ['sessionStorage', false],
  ])('clear apaga a sessão da memória e do %s e avisa quem escuta', async (_name, rememberMe) => {
    const store = await loadTokenStore()
    const listener = vi.fn()
    store.subscribeToClear(listener)
    store.set({ accessToken: 'access-1', refreshToken: 'refresh-1', rememberMe })

    store.clear()

    expect(store.hasSession()).toBe(false)
    expect(valuesOf(localStorage)).toEqual([])
    expect(valuesOf(sessionStorage)).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)
    expect((await loadTokenStore()).hasSession()).toBe(false)
  })

  it('clear repassa o motivo "expired" a quem escuta; sem motivo, é saída voluntária', async () => {
    const store = await loadTokenStore()
    const listener = vi.fn()
    store.subscribeToClear(listener)

    store.set({ accessToken: 'a', refreshToken: 'r' })
    store.clear('expired')
    store.set({ accessToken: 'a', refreshToken: 'r' })
    store.clear()

    expect(listener).toHaveBeenNthCalledWith(1, 'expired')
    expect(listener).toHaveBeenNthCalledWith(2, undefined)
  })

  it('clear apaga também um refresh token que sobrou nos dois storages', async () => {
    localStorage.setItem(REFRESH_KEY, 'velho-local')
    sessionStorage.setItem(REFRESH_KEY, 'velho-sessao')
    const store = await loadTokenStore()

    store.clear()

    expect(valuesOf(localStorage)).toEqual([])
    expect(valuesOf(sessionStorage)).toEqual([])
  })

  it('clear sem sessão não avisa ninguém', async () => {
    const store = await loadTokenStore()
    const listener = vi.fn()
    store.subscribeToClear(listener)
    store.clear()
    expect(listener).not.toHaveBeenCalled()
  })

  it('não persiste a sessão de demonstração em nenhum storage', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'demo-access-token', refreshToken: 'demo-refresh-token', demoUser: '{}', rememberMe: true })

    expect(valuesOf(localStorage)).toEqual([])
    expect(valuesOf(sessionStorage)).toEqual([])
    expect((await loadTokenStore()).hasSession()).toBe(false)
  })

  it('remove o item antigo que guardava access e refresh tokens juntos', async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ accessToken: 'velho', refreshToken: 'velho' }))
    sessionStorage.setItem(LEGACY_KEY, JSON.stringify({ accessToken: 'velho', refreshToken: 'velho' }))

    const store = await loadTokenStore()

    expect(localStorage.getItem(LEGACY_KEY)).toBeNull()
    expect(sessionStorage.getItem(LEGACY_KEY)).toBeNull()
    expect(store.hasSession()).toBe(false)
  })

  it('continua funcionando em memória quando o storage recusa gravação', async () => {
    const store = await loadTokenStore()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })

    expect(() => store.set({ accessToken: 'access-1', refreshToken: 'refresh-1', rememberMe: true })).not.toThrow()
    expect(store.hasSession()).toBe(true)
    expect(store.getAccessToken()).toBe('access-1')
  })
})
