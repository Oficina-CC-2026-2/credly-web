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

  describe('rotate (refresh rotacionado pelo servidor)', () => {
    const rotated = { accessToken: 'access-novo', refreshToken: 'refresh-novo' }
    const persistedStore = async () => {
      const store = new SecureTokenStore()
      await store.set({ accessToken: 'access-antigo', refreshToken: 'refresh-antigo' }, true)
      jest.clearAllMocks()
      secureStoreMock.setItemAsync.mockResolvedValue()
      secureStoreMock.deleteItemAsync.mockResolvedValue()
      return store
    }

    it('troca o par inteiro na memória e no SecureStore, gravando o refresh antes do access', async () => {
      const store = await persistedStore()

      await store.rotate(rotated)

      expect(await store.getAccessToken()).toBe('access-novo')
      expect(await store.getRefreshToken()).toBe('refresh-novo')
      expect(secureStoreMock.setItemAsync.mock.calls.map(([key, value]) => [key, value])).toEqual([
        ['credly.refresh-token', 'refresh-novo'],
        ['credly.access-token', 'access-novo'],
      ])
    })

    // O refresh antigo já foi invalidado no servidor: perder o novo derrubaria a sessão.
    it('mantém o par novo na memória e rejeita quando a persistência falha', async () => {
      const store = await persistedStore()
      secureStoreMock.setItemAsync.mockRejectedValueOnce(new Error('keystore indisponível'))

      await expect(store.rotate(rotated)).rejects.toThrow('keystore indisponível')

      expect(await store.getAccessToken()).toBe('access-novo')
      expect(await store.getRefreshToken()).toBe('refresh-novo')
      // O refresh é a primeira gravação: se ela falha, o access não vai sozinho para o aparelho.
      expect(secureStoreMock.setItemAsync).toHaveBeenCalledTimes(1)
    })

    it('sem sessão (logout durante a renovação) não grava nada nem ressuscita a sessão', async () => {
      const store = await persistedStore()
      await store.clear()
      jest.clearAllMocks()

      await store.rotate(rotated)

      expect(secureStoreMock.setItemAsync).not.toHaveBeenCalled()
      expect(await store.hasSession()).toBe(false)
    })

    it('logout no meio da gravação apaga o que acabou de ser gravado', async () => {
      const store = await persistedStore()
      secureStoreMock.setItemAsync.mockImplementation(async (key) => {
        if (key === 'credly.access-token') await store.clear()
      })
      jest.clearAllMocks()
      secureStoreMock.deleteItemAsync.mockResolvedValue()

      await store.rotate(rotated)

      expect(await store.hasSession()).toBe(false)
      // clear() (2 chaves) + limpeza da gravação que terminou depois dele (2 chaves).
      expect(secureStoreMock.deleteItemAsync).toHaveBeenCalledTimes(4)
    })

    it('sessão só em memória troca o par sem tocar o SecureStore', async () => {
      const store = new SecureTokenStore()
      await store.set({ accessToken: 'access-antigo', refreshToken: 'refresh-antigo' }, false)
      jest.clearAllMocks()

      await store.rotate(rotated)

      expect(secureStoreMock.setItemAsync).not.toHaveBeenCalled()
      expect(await store.getRefreshToken()).toBe('refresh-novo')
    })
  })
})
