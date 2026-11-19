type SessionTokens = {
  accessToken: string
  refreshToken: string
  demoUser?: string
}

let tokens: SessionTokens | null = null
const clearListeners = new Set<() => void>()

// Remover tokens persistidos por versões anteriores. A sessão Web fica em memória.
try { globalThis.localStorage?.removeItem('credly:auth:tokens:v1') } catch { /* armazenamento indisponível */ }

export const tokenStore = {
  getAccessToken: () => tokens?.accessToken ?? null,
  getRefreshToken: () => tokens?.refreshToken ?? null,
  getDemoUser: () => tokens?.demoUser ?? null,
  set(sessionTokens: SessionTokens) {
    tokens = sessionTokens
  },
  setAccessToken(accessToken: string) {
    if (tokens) tokens = { ...tokens, accessToken }
  },
  clear() {
    const hadSession = tokens !== null
    tokens = null
    if (hadSession) clearListeners.forEach((listener) => listener())
  },
  hasSession: () => Boolean(tokens?.accessToken && tokens?.refreshToken),
  subscribeToClear(listener: () => void) {
    clearListeners.add(listener)
    return () => {
      clearListeners.delete(listener)
    }
  },
}

export type { SessionTokens }
