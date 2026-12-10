import { SecureTokenStore } from './secure-token-store.web'

function fakeSessionStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
    removeItem: (key: string) => { data.delete(key) },
  }
}

describe('SecureTokenStore (web)', () => {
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

  it('rotate troca o par na memória e no sessionStorage', async () => {
    const store = new SecureTokenStore()
    await store.set({ accessToken: 'access-antigo', refreshToken: 'refresh-antigo' }, true)

    await store.rotate({ accessToken: 'access-novo', refreshToken: 'refresh-novo' })

    expect(await store.getAccessToken()).toBe('access-novo')
    expect(await store.getRefreshToken()).toBe('refresh-novo')
    expect(session.data.get('credly.access-token')).toBe('access-novo')
    expect(session.data.get('credly.refresh-token')).toBe('refresh-novo')
  })

  it('rotate numa sessão sem "manter conectado" não grava nada no sessionStorage', async () => {
    const store = new SecureTokenStore()
    await store.set({ accessToken: 'access-antigo', refreshToken: 'refresh-antigo' }, false)

    await store.rotate({ accessToken: 'access-novo', refreshToken: 'refresh-novo' })

    expect(await store.getRefreshToken()).toBe('refresh-novo')
    expect(session.data.size).toBe(0)
  })

  it('rotate sem sessão (logout durante a renovação) não ressuscita a sessão', async () => {
    const store = new SecureTokenStore()
    await store.set({ accessToken: 'access-antigo', refreshToken: 'refresh-antigo' }, true)
    await store.clear()

    await store.rotate({ accessToken: 'access-novo', refreshToken: 'refresh-novo' })

    expect(await store.hasSession()).toBe(false)
    expect(session.data.size).toBe(0)
  })
})
