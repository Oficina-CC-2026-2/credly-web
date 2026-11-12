type SessionTokens = {
  accessToken: string
  refreshToken: string
  demoUser?: string
}

const STORAGE_KEY = 'credly:auth:tokens:v1'
const clearListeners = new Set<() => void>()

function storage(): Storage | null {
  try { return globalThis.localStorage ?? null } catch { return null }
}

function read(): SessionTokens | null {
  const raw = storage()?.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<SessionTokens>
    return typeof value.accessToken === 'string' && value.accessToken &&
      typeof value.refreshToken === 'string' && value.refreshToken
      ? {
          accessToken: value.accessToken,
          refreshToken: value.refreshToken,
          ...(typeof value.demoUser === 'string' && value.demoUser ? { demoUser: value.demoUser } : {}),
        }
      : null
  } catch {
    storage()?.removeItem(STORAGE_KEY)
    return null
  }
}

function persist(value: SessionTokens | null) {
  const target = storage()
  if (!target) return
  if (value) target.setItem(STORAGE_KEY, JSON.stringify(value))
  else target.removeItem(STORAGE_KEY)
}

let tokens: SessionTokens | null = read()

if (typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('storage', (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return
    const hadSession = tokens !== null
    tokens = read()
    if (hadSession && tokens === null) clearListeners.forEach((listener) => listener())
  })
}

export const tokenStore = {
  getAccessToken: () => tokens?.accessToken ?? null,
  getRefreshToken: () => tokens?.refreshToken ?? null,
  getDemoUser: () => tokens?.demoUser ?? null,
  set(sessionTokens: SessionTokens) {
    tokens = sessionTokens
    persist(tokens)
  },
  setAccessToken(accessToken: string) {
    if (tokens) {
      tokens = { ...tokens, accessToken }
      persist(tokens)
    }
  },
  clear() {
    const hadSession = tokens !== null
    tokens = null
    persist(null)
    if (hadSession) clearListeners.forEach((listener) => listener())
  },
  hasSession: () => Boolean(tokens?.accessToken && tokens?.refreshToken),
  subscribeToClear(listener: () => void) {
    clearListeners.add(listener)
    return () => { clearListeners.delete(listener) }
  },
}

export type { SessionTokens }
