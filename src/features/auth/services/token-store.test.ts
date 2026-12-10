import { beforeEach, describe, expect, it, vi } from 'vitest'

const REFRESH_KEY = 'credly:auth:refresh:v1'
const LEGACY_KEY = 'credly:auth:tokens:v1'
const CSRF_COOKIE = 'credly_csrf'

// O módulo lê o ambiente ao ser carregado: recarregá-lo simula recarregar a página.
async function loadTokenStore() {
  vi.resetModules()
  return (await import('./token-store')).tokenStore
}

function valuesOf(storage: Storage) {
  return Array.from({ length: storage.length }, (_, index) => storage.getItem(storage.key(index)!))
}

// Faz o papel do servidor: grava (ou apaga) o cookie legível que acompanha o refresh httpOnly.
function setCsrfCookie(value: string | null) {
  document.cookie = value === null
    ? `${CSRF_COOKIE}=; Max-Age=0; Path=/`
    : `${CSRF_COOKIE}=${encodeURIComponent(value)}; Path=/`
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  setCsrfCookie(null)
  vi.restoreAllMocks()
})

describe('token-store: access em memória, refresh só no cookie httpOnly do servidor', () => {
  it('nunca grava token nenhum no Web Storage', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'access-1' })
    store.setAccessToken('access-2')

    expect(valuesOf(localStorage)).toEqual([])
    expect(valuesOf(sessionStorage)).toEqual([])
    expect(store.getAccessToken()).toBe('access-2')
  })

  it('não expõe nenhuma API para ler ou gravar refresh token', async () => {
    const store = await loadTokenStore()
    expect(Object.keys(store).filter((key) => /refresh/i.test(key))).toEqual([])
  })

  it('apaga refresh tokens que versões anteriores deixaram no localStorage e no sessionStorage', async () => {
    localStorage.setItem(REFRESH_KEY, 'velho-local')
    sessionStorage.setItem(REFRESH_KEY, 'velho-sessao')
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ accessToken: 'velho', refreshToken: 'velho' }))
    sessionStorage.setItem(LEGACY_KEY, JSON.stringify({ accessToken: 'velho', refreshToken: 'velho' }))

    const store = await loadTokenStore()

    expect(valuesOf(localStorage)).toEqual([])
    expect(valuesOf(sessionStorage)).toEqual([])
    expect(store.hasSession()).toBe(false)
  })

  it('após recarregar, o cookie legível do servidor indica que ainda há sessão, sem access token', async () => {
    const before = await loadTokenStore()
    before.set({ accessToken: 'access-1' })
    setCsrfCookie('csrf-1')

    const reloaded = await loadTokenStore()
    expect(reloaded.getAccessToken()).toBeNull()
    expect(reloaded.hasSession()).toBe(true)
    expect(reloaded.getCsrfToken()).toBe('csrf-1')
  })

  it('sem cookie e sem access token não há sessão', async () => {
    const store = await loadTokenStore()
    expect(store.hasSession()).toBe(false)
    expect(store.getCsrfToken()).toBeNull()
  })

  it('lê o token CSRF entre outros cookies e decodifica o valor', async () => {
    document.cookie = 'outro=1; Path=/'
    setCsrfCookie('a b/c==')
    document.cookie = 'credly_csrf_falso=zzz; Path=/'
    const store = await loadTokenStore()

    expect(store.getCsrfToken()).toBe('a b/c==')
    document.cookie = 'outro=; Max-Age=0; Path=/'
    document.cookie = 'credly_csrf_falso=; Max-Age=0; Path=/'
  })

  it('clear encerra a sessão local, avisa quem escuta e ignora o cookie até o próximo login', async () => {
    const store = await loadTokenStore()
    const listener = vi.fn()
    store.subscribeToClear(listener)
    store.set({ accessToken: 'access-1' })
    setCsrfCookie('csrf-1')

    store.clear()

    expect(store.getAccessToken()).toBeNull()
    expect(store.hasSession()).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
    // Uma renovação em voo que termina depois do logout não ressuscita a sessão.
    store.setAccessToken('tardio')
    expect(store.getAccessToken()).toBeNull()

    store.set({ accessToken: 'access-2' })
    expect(store.hasSession()).toBe(true)
    expect(store.getAccessToken()).toBe('access-2')
  })

  it('clear repassa o motivo "expired" a quem escuta; sem motivo, é saída voluntária', async () => {
    const store = await loadTokenStore()
    const listener = vi.fn()
    store.subscribeToClear(listener)

    store.set({ accessToken: 'a' })
    store.clear('expired')
    store.set({ accessToken: 'a' })
    store.clear()

    expect(listener).toHaveBeenNthCalledWith(1, 'expired')
    expect(listener).toHaveBeenNthCalledWith(2, undefined)
  })

  it('clear de uma sessão restaurada só pelo cookie também avisa quem escuta', async () => {
    setCsrfCookie('csrf-1')
    const store = await loadTokenStore()
    const listener = vi.fn()
    store.subscribeToClear(listener)

    store.clear('expired')

    expect(listener).toHaveBeenCalledWith('expired')
    expect(store.hasSession()).toBe(false)
  })

  it('clear sem sessão não avisa ninguém', async () => {
    const store = await loadTokenStore()
    const listener = vi.fn()
    store.subscribeToClear(listener)
    store.clear()
    expect(listener).not.toHaveBeenCalled()
  })

  it('a sessão de demonstração vive só em memória e não depende do cookie', async () => {
    const store = await loadTokenStore()
    store.set({ accessToken: 'demo-access-token', demoUser: '{}' })

    expect(store.hasSession()).toBe(true)
    expect(store.getDemoUser()).toBe('{}')
    expect(valuesOf(localStorage)).toEqual([])
    expect(valuesOf(sessionStorage)).toEqual([])
    expect((await loadTokenStore()).hasSession()).toBe(false)
  })

  it('continua funcionando em memória quando o Web Storage recusa gravação', async () => {
    const store = await loadTokenStore()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })

    expect(() => store.set({ accessToken: 'access-1' })).not.toThrow()
    expect(store.hasSession()).toBe(true)
    expect(store.getAccessToken()).toBe('access-1')
  })

  it('carrega mesmo com o Web Storage bloqueado pelo navegador', async () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('bloqueado') })
    await expect(loadTokenStore()).resolves.toBeDefined()
  })
})
