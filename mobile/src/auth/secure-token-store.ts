import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import type { SessionTokens, TokenStorage } from './types'

const ACCESS_TOKEN_KEY = 'credly.access-token'
const REFRESH_TOKEN_KEY = 'credly.refresh-token'
const secureOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
}

export class SecureTokenStore implements TokenStorage {
  private tokens: SessionTokens | null = null
  private persisted = false
  private readonly clearListeners = new Set<() => void>()

  private get webStorage(): Storage | null {
    if (Platform.OS !== 'web') return null
    try {
      return globalThis.localStorage
    } catch {
      return null
    }
  }

  private async readPersistedToken(key: string) {
    const storage = this.webStorage
    if (Platform.OS === 'web') return storage?.getItem(key) ?? null
    return SecureStore.getItemAsync(key)
  }

  private async writePersistedToken(key: string, value: string) {
    const storage = this.webStorage
    if (storage) {
      storage.setItem(key, value)
      return
    }
    if (Platform.OS === 'web') return
    await SecureStore.setItemAsync(key, value, secureOptions)
  }

  private async deletePersistedToken(key: string) {
    const storage = this.webStorage
    if (storage) {
      storage.removeItem(key)
      return
    }
    if (Platform.OS === 'web') return
    await SecureStore.deleteItemAsync(key)
  }

  async hydrate() {
    this.tokens = null
    this.persisted = false
    const [accessToken, refreshToken] = await Promise.all([
      this.readPersistedToken(ACCESS_TOKEN_KEY),
      this.readPersistedToken(REFRESH_TOKEN_KEY),
    ])
    if (accessToken && refreshToken) {
      this.tokens = { accessToken, refreshToken }
      this.persisted = true
      return
    }
    await this.deletePersistedTokens()
  }

  async getAccessToken() {
    return this.tokens?.accessToken ?? null
  }

  async getRefreshToken() {
    return this.tokens?.refreshToken ?? null
  }

  async set(tokens: SessionTokens, persist: boolean) {
    if (!persist) {
      await this.deletePersistedTokens()
      this.tokens = tokens
      return
    }
    try {
      await Promise.all([
        this.writePersistedToken(ACCESS_TOKEN_KEY, tokens.accessToken),
        this.writePersistedToken(REFRESH_TOKEN_KEY, tokens.refreshToken),
      ])
      this.tokens = tokens
      this.persisted = true
    } catch (error) {
      this.tokens = null
      await Promise.allSettled([
        this.deletePersistedToken(ACCESS_TOKEN_KEY),
        this.deletePersistedToken(REFRESH_TOKEN_KEY),
      ])
      throw error
    }
  }

  async setAccessToken(accessToken: string) {
    if (!this.tokens) return
    if (this.persisted) {
      await this.writePersistedToken(ACCESS_TOKEN_KEY, accessToken)
    }
    this.tokens = { ...this.tokens, accessToken }
  }

  private async deletePersistedTokens() {
    this.persisted = false
    await Promise.all([
      this.deletePersistedToken(ACCESS_TOKEN_KEY),
      this.deletePersistedToken(REFRESH_TOKEN_KEY),
    ])
  }

  async clear() {
    const hadSession = this.tokens !== null
    this.tokens = null
    try {
      await this.deletePersistedTokens()
    } finally {
      if (hadSession) this.clearListeners.forEach((listener) => listener())
    }
  }

  async hasSession() {
    return Boolean(this.tokens?.accessToken && this.tokens?.refreshToken)
  }

  subscribeToClear(listener: () => void) {
    this.clearListeners.add(listener)
    return () => {
      this.clearListeners.delete(listener)
    }
  }
}

export const secureTokenStore = new SecureTokenStore()
