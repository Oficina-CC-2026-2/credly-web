type SessionTokens = {
  accessToken: string
  refreshToken: string
}

let tokens: SessionTokens | null = null
const clearListeners = new Set<() => void>()

export const tokenStore = {
  getAccessToken: () => tokens?.accessToken ?? null,
  getRefreshToken: () => tokens?.refreshToken ?? null,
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
