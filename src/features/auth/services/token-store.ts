type SessionTokens = {
  accessToken: string
  refreshToken: string
  demoUser?: string
}

// Só o refresh token é persistido (localStorage); o access token vive apenas em
// memória. Depois de recarregar a página, o ApiClient renova o access token com
// o refresh token persistido antes da primeira chamada autenticada.
const REFRESH_TOKEN_KEY = 'credly:auth:refresh:v1'
// Versões anteriores guardavam access e refresh tokens juntos neste item.
const LEGACY_TOKENS_KEY = 'credly:auth:tokens:v1'

function persistedStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null // acesso ao localStorage bloqueado pelo navegador
  }
}

function readRefreshToken(): string | null {
  try {
    return persistedStorage()?.getItem(REFRESH_TOKEN_KEY) || null
  } catch {
    return null
  }
}

function writeRefreshToken(token: string | null) {
  try {
    const storage = persistedStorage()
    if (token) storage?.setItem(REFRESH_TOKEN_KEY, token)
    else storage?.removeItem(REFRESH_TOKEN_KEY)
  } catch {
    // Armazenamento indisponível: a sessão vale só até recarregar a página.
  }
}

try { persistedStorage()?.removeItem(LEGACY_TOKENS_KEY) } catch { /* armazenamento indisponível */ }

let accessToken: string | null = null
let refreshToken: string | null = readRefreshToken()
let demoUser: string | null = null
const clearListeners = new Set<() => void>()

export const tokenStore = {
  getAccessToken: () => accessToken,
  getRefreshToken: () => refreshToken,
  getDemoUser: () => demoUser,
  set(sessionTokens: SessionTokens) {
    accessToken = sessionTokens.accessToken
    refreshToken = sessionTokens.refreshToken
    demoUser = sessionTokens.demoUser ?? null
    // A sessão de demonstração nunca é persistida.
    writeRefreshToken(demoUser ? null : refreshToken)
  },
  setAccessToken(nextAccessToken: string) {
    if (refreshToken) accessToken = nextAccessToken
  },
  clear() {
    const hadSession = refreshToken !== null || accessToken !== null
    accessToken = null
    refreshToken = null
    demoUser = null
    writeRefreshToken(null)
    if (hadSession) clearListeners.forEach((listener) => listener())
  },
  // Basta o refresh token: após recarregar, o access token ainda será renovado.
  hasSession: () => Boolean(refreshToken),
  subscribeToClear(listener: () => void) {
    clearListeners.add(listener)
    return () => {
      clearListeners.delete(listener)
    }
  },
}

export type { SessionTokens }
