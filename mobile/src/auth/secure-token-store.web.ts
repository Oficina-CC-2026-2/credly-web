import type { SessionTokens, TokenStorage } from './types'

// Variante só para `expo start --web` (teste no navegador). expo-secure-store não
// existe na web; aqui "manter conectado" usa sessionStorage, que morre com a aba.
const ACCESS_TOKEN_KEY = 'credly.access-token'
const REFRESH_TOKEN_KEY = 'credly.refresh-token'

const storage = (): Storage | null => (typeof sessionStorage === 'undefined' ? null : sessionStorage)

export class SecureTokenStore implements TokenStorage {
  private tokens: SessionTokens | null = null
  private persisted = false
  private readonly clearListeners = new Set<() => void>()

  async hydrate() {
    this.tokens = null
    this.persisted = false
    const accessToken = storage()?.getItem(ACCESS_TOKEN_KEY)
    const refreshToken = storage()?.getItem(REFRESH_TOKEN_KEY)
    if (accessToken && refreshToken) {
      this.tokens = { accessToken, refreshToken }
      this.persisted = true
      return
    }
    this.deletePersistedTokens()
  }

  async getAccessToken() {
    return this.tokens?.accessToken ?? null
  }

  async getRefreshToken() {
    return this.tokens?.refreshToken ?? null
  }

  async set(tokens: SessionTokens, persist: boolean) {
    if (!persist) {
      this.deletePersistedTokens()
      this.tokens = tokens
      return
    }
    storage()?.setItem(ACCESS_TOKEN_KEY, tokens.accessToken)
    storage()?.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken)
    this.tokens = tokens
    this.persisted = true
  }

  async rotate(tokens: SessionTokens) {
    if (!this.tokens) return
    this.tokens = { ...tokens }
    if (!this.persisted) return
    storage()?.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken)
    storage()?.setItem(ACCESS_TOKEN_KEY, tokens.accessToken)
  }

  private deletePersistedTokens() {
    this.persisted = false
    storage()?.removeItem(ACCESS_TOKEN_KEY)
    storage()?.removeItem(REFRESH_TOKEN_KEY)
  }

  async clear() {
    const hadSession = this.tokens !== null
    this.tokens = null
    try {
      this.deletePersistedTokens()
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
