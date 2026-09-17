import * as SecureStore from 'expo-secure-store'
import { SecureTokenStore } from './secure-token-store'

const secureStoreMock = SecureStore as jest.Mocked<typeof SecureStore>

beforeEach(() => {
  jest.clearAllMocks()
  secureStoreMock.getItemAsync.mockResolvedValue(null)
  secureStoreMock.setItemAsync.mockResolvedValue()
  secureStoreMock.deleteItemAsync.mockResolvedValue()
})

describe('SecureTokenStore', () => {
  it('persiste tokens somente no SecureStore quando solicitado', async () => {
    const store = new SecureTokenStore()
    await store.set({ accessToken: 'access', refreshToken: 'refresh' }, true)

    expect(secureStoreMock.setItemAsync).toHaveBeenCalledTimes(2)
    expect(await store.getAccessToken()).toBe('access')
    expect(await store.getRefreshToken()).toBe('refresh')
  })

  it('mantém a sessão somente em memória quando persistência está desativada', async () => {
    const store = new SecureTokenStore()
    await store.set({ accessToken: 'access', refreshToken: 'refresh' }, false)

    expect(secureStoreMock.setItemAsync).not.toHaveBeenCalled()
    expect(secureStoreMock.deleteItemAsync).toHaveBeenCalledTimes(2)
    expect(await store.hasSession()).toBe(true)
  })

  it('restaura uma sessão protegida e anuncia sua limpeza', async () => {
    secureStoreMock.getItemAsync
      .mockResolvedValueOnce('stored-access')
      .mockResolvedValueOnce('stored-refresh')
    const store = new SecureTokenStore()
    const listener = jest.fn()
    store.subscribeToClear(listener)

    await store.hydrate()
    expect(await store.hasSession()).toBe(true)

    await store.clear()
    expect(await store.hasSession()).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(secureStoreMock.deleteItemAsync).toHaveBeenCalledTimes(2)
  })
})
