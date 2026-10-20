import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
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

  it('não mantém tokens na memória quando a persistência falha parcialmente', async () => {
    secureStoreMock.setItemAsync
      .mockResolvedValueOnce()
      .mockRejectedValueOnce(new Error('keystore indisponível'))
    const store = new SecureTokenStore()

    await expect(store.set({ accessToken: 'access', refreshToken: 'refresh' }, true))
      .rejects.toThrow('keystore indisponível')
    expect(await store.hasSession()).toBe(false)
    expect(secureStoreMock.deleteItemAsync).toHaveBeenCalledTimes(2)
  })

  it('não troca o access token em memória quando a atualização segura falha', async () => {
    const store = new SecureTokenStore()
    await store.set({ accessToken: 'access-antigo', refreshToken: 'refresh' }, true)
    secureStoreMock.setItemAsync.mockRejectedValueOnce(new Error('keystore indisponível'))

    await expect(store.setAccessToken('access-novo')).rejects.toThrow('keystore indisponível')
    expect(await store.getAccessToken()).toBe('access-antigo')
  })

  it('usa localStorage no Expo Web sem chamar o SecureStore nativo', async () => {
    const originalPlatform = Platform.OS
    const values = new Map<string, string>()
    const localStorage = {
      getItem: jest.fn((key: string) => values.get(key) ?? null),
      setItem: jest.fn((key: string, value: string) => { values.set(key, value) }),
      removeItem: jest.fn((key: string) => { values.delete(key) }),
    }
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage })

    try {
      const store = new SecureTokenStore()
      await store.set({ accessToken: 'web-access', refreshToken: 'web-refresh' }, true)

      const restored = new SecureTokenStore()
      await restored.hydrate()

      expect(await restored.getAccessToken()).toBe('web-access')
      expect(await restored.getRefreshToken()).toBe('web-refresh')
      expect(secureStoreMock.setItemAsync).not.toHaveBeenCalled()
      expect(secureStoreMock.getItemAsync).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform })
      Reflect.deleteProperty(globalThis, 'localStorage')
    }
  })
})
