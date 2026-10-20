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
})

it.each([true, false])('só restaura após recriar o app se manter conectado=%s', async (persist) => {
  const native = new Map<string, string>()
  secureStoreMock.setItemAsync.mockImplementation(async (key, value) => { native.set(key, value) })
  secureStoreMock.getItemAsync.mockImplementation(async (key) => native.get(key) ?? null)
  secureStoreMock.deleteItemAsync.mockImplementation(async (key) => { native.delete(key) })
  await new SecureTokenStore().set({ accessToken: 'access', refreshToken: 'refresh' }, persist)
  const reopened = new SecureTokenStore()
  await reopened.hydrate()
  expect(await reopened.hasSession()).toBe(persist)
})
