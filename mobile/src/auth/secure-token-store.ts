import * as SecureStore from 'expo-secure-store'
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

  async hydrate() {
    this.tokens = null
    this.persisted = false
    const [accessToken, refreshToken] = await Promise.all([
      SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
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
        SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.accessToken, secureOptions),
        SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken, secureOptions),
      ])
      this.tokens = tokens
      this.persisted = true
    } catch (error) {
      this.tokens = null
      await Promise.allSettled([
        SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
        SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
      ])
      throw error
    }
  }

  async setAccessToken(accessToken: string) {
    if (!this.tokens) return
    if (this.persisted) {
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken, secureOptions)
    }
    this.tokens = { ...this.tokens, accessToken }
  }

  private async deletePersistedTokens() {
    this.persisted = false
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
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
