import { initialTokens, rotatingServer } from '../test/auth-server'
import { MobileApiClient } from './api-client'
import { SecureTokenStore } from './secure-token-store.web'

// Regressão do achado A4 (Expo web "persiste o refresh antigo"): o cliente real e o store web real
// juntos, contra um servidor que gasta cada refresh uma única vez (sem tolerância de reuso) e
// derruba a sessão inteira se o refresh antigo voltar. Os testes unitários de cada peça usam o
// outro lado de mentira; aqui nenhum dos dois é.
const ACCESS_KEY = 'credly.access-token'
const REFRESH_KEY = 'credly.refresh-token'

function fakeSessionStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
    removeItem: (key: string) => { data.delete(key) },
  }
}

describe('sessão web: o refresh rotacionado chega ao sessionStorage', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  let session: ReturnType<typeof fakeSessionStorage>

  beforeEach(() => {
    session = fakeSessionStorage()
    Object.defineProperty(globalThis, 'sessionStorage', { value: session, configurable: true })
  })

  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else delete (globalThis as { sessionStorage?: unknown }).sessionStorage
  })

  /** O que o app faz ao abrir a página: store novo, hidratado do sessionStorage, e cliente novo. */
  async function openPage(server: ReturnType<typeof rotatingServer>) {
    const store = new SecureTokenStore()
    await store.hydrate()
    return { store, client: new MobileApiClient('http://api.test', store, server.fetcher) }
  }

  it('três renovações seguidas na mesma página trocam o refresh a cada uma, sem derrubar a sessão', async () => {
    const server = rotatingServer()
    const store = new SecureTokenStore()
    await store.set({ ...initialTokens }, true)
    const client = new MobileApiClient('http://api.test', store, server.fetcher)

    for (const generation of [1, 2, 3]) {
      server.expireAccess()
      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      expect(session.data.get(REFRESH_KEY)).toBe(`refresh-${generation}`)
      expect(session.data.get(ACCESS_KEY)).toBe(`access-${generation}`)
    }

    expect(server.refreshesSeen).toEqual(['refresh-0', 'refresh-1', 'refresh-2'])
    expect(server.revoked).toBe(false)
    expect(await store.hasSession()).toBe(true)
  })

  it('três recargas da página com o access expirado no sessionStorage seguem a cadeia de refresh', async () => {
    const server = rotatingServer()
    const first = new SecureTokenStore()
    await first.set({ ...initialTokens }, true)

    for (const generation of [1, 2, 3]) {
      // O que o testador fez: trocar só o access por um valor vencido e recarregar.
      session.data.set(ACCESS_KEY, 'expirado')
      const refreshBefore = session.data.get(REFRESH_KEY)
      const { store, client } = await openPage(server)

      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })

      expect(session.data.get(REFRESH_KEY)).toBe(`refresh-${generation}`)
      expect(session.data.get(REFRESH_KEY)).not.toBe(refreshBefore)
      expect(await store.getRefreshToken()).toBe(`refresh-${generation}`)
    }

    expect(server.refreshesSeen).toEqual(['refresh-0', 'refresh-1', 'refresh-2'])
    expect(server.revoked).toBe(false)
  })

  it('várias requisições com 401 ao mesmo tempo gastam um refresh só e gravam o par novo', async () => {
    const server = rotatingServer()
    const store = new SecureTokenStore()
    await store.set({ ...initialTokens }, true)
    const client = new MobileApiClient('http://api.test', store, server.fetcher)

    server.expireAccess()
    await Promise.all([1, 2, 3, 4].map(() => client.request('/private', { authenticated: true })))

    expect(server.refreshesSeen).toEqual(['refresh-0'])
    expect(session.data.get(REFRESH_KEY)).toBe('refresh-1')
    expect(server.revoked).toBe(false)
  })

  it('sem "manter conectado" a sessão renova na memória e nada vai para o sessionStorage', async () => {
    const server = rotatingServer()
    const store = new SecureTokenStore()
    await store.set({ ...initialTokens }, false)
    const client = new MobileApiClient('http://api.test', store, server.fetcher)

    for (const generation of [1, 2, 3]) {
      server.expireAccess()
      await expect(client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
      expect(await store.getRefreshToken()).toBe(`refresh-${generation}`)
    }

    expect(session.data.size).toBe(0)
    expect(server.revoked).toBe(false)
    // Recarregar a página sem a opção encerra a sessão: não há o que hidratar.
    const { store: reloaded } = await openPage(server)
    expect(await reloaded.hasSession()).toBe(false)
  })

  it('o refresh gravado numa página é o que a página seguinte apresenta ao servidor', async () => {
    const server = rotatingServer()
    const first = await (async () => {
      const store = new SecureTokenStore()
      await store.set({ ...initialTokens }, true)
      return { store, client: new MobileApiClient('http://api.test', store, server.fetcher) }
    })()
    server.expireAccess()
    await first.client.request('/private', { authenticated: true })

    // Recarga sem expirar nada: o par gravado ainda vale e não gasta refresh.
    const second = await openPage(server)
    await expect(second.client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
    expect(server.refreshesSeen).toEqual(['refresh-0'])

    server.expireAccess()
    await expect(second.client.request('/private', { authenticated: true })).resolves.toEqual({ ok: true })
    expect(server.refreshesSeen).toEqual(['refresh-0', 'refresh-1'])
    expect(server.revoked).toBe(false)
  })
})
