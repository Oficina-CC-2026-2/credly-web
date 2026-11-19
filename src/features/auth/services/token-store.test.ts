import { beforeEach, describe, expect, it, vi } from 'vitest'

const REFRESH_KEY = 'credly:auth:refresh:v1'
const LEGACY_KEY = 'credly:auth:tokens:v1'

// O módulo lê o localStorage ao ser carregado: recarregá-lo simula recarregar a página.
async function loadTokenStore() {
  vi.resetModules()
  return (await import('./token-store')).tokenStore
}

function persistedValues() {
  return Array.from({ length: localStorage.length }, (_, index) => localStorage.getItem(localStorage.key(index)!))
}

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('token-store: access em memória, refresh persistido', () => {
  it('persiste só o refresh token; o access token nunca vai para o storage', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'access-1', refreshToken: 'refresh-1' })

    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
    expect(persistedValues()).toEqual(['refresh-1'])
  })

  it('após recarregar, a sessão continua com o refresh token e sem access token', async () => {
    const before = await loadTokenStore()
    before.set({ accessToken: 'access-1', refreshToken: 'refresh-1' })

    const reloaded = await loadTokenStore()
    expect(reloaded.hasSession()).toBe(true)
    expect(reloaded.getRefreshToken()).toBe('refresh-1')
    expect(reloaded.getAccessToken()).toBeNull()
  })

  it('setAccessToken guarda o novo access token só em memória', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'access-1', refreshToken: 'refresh-1' })
    store.setAccessToken('access-2')

    expect(store.getAccessToken()).toBe('access-2')
    expect(persistedValues()).toEqual(['refresh-1'])
  })

  it('clear apaga a sessão da memória e do storage e avisa quem escuta', async () => {
    const store = await loadTokenStore()
    const listener = vi.fn()
    store.subscribeToClear(listener)
    store.set({ accessToken: 'access-1', refreshToken: 'refresh-1' })

    store.clear()

    expect(store.hasSession()).toBe(false)
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull()
    expect(listener).toHaveBeenCalledTimes(1)
    expect((await loadTokenStore()).hasSession()).toBe(false)
  })

  it('clear sem sessão não avisa ninguém', async () => {
    const store = await loadTokenStore()
    const listener = vi.fn()
    store.subscribeToClear(listener)
    store.clear()
    expect(listener).not.toHaveBeenCalled()
  })

  it('não persiste a sessão de demonstração', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'demo-access-token', refreshToken: 'demo-refresh-token', demoUser: '{}' })

    expect(persistedValues()).toEqual([])
    expect((await loadTokenStore()).hasSession()).toBe(false)
  })

  it('remove o item antigo que guardava access e refresh tokens juntos', async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ accessToken: 'velho', refreshToken: 'velho' }))

    const store = await loadTokenStore()

    expect(localStorage.getItem(LEGACY_KEY)).toBeNull()
    expect(store.hasSession()).toBe(false)
  })

  it('continua funcionando em memória quando o storage recusa gravação', async () => {
    const store = await loadTokenStore()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })

    expect(() => store.set({ accessToken: 'access-1', refreshToken: 'refresh-1' })).not.toThrow()
    expect(store.hasSession()).toBe(true)
    expect(store.getAccessToken()).toBe('access-1')
  })
})
