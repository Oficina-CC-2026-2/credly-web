type SessionTokens = {
  accessToken: string
  refreshToken: string
  demoUser?: string
  rememberMe?: boolean
}

// Por que a sessão foi limpa: 'expired' quando o servidor deixou de aceitá-la (a tela de login
// avisa "Sua sessão expirou"); sem motivo é saída voluntária ou descarte local.
type ClearReason = 'expired'
type ClearListener = (reason?: ClearReason) => void

// Só o refresh token é persistido; o access token vive apenas em memória. Com "Manter-me
// conectado" marcado ele vai para o localStorage (sobrevive ao fechar o navegador); sem
// marcar, para o sessionStorage (vale só enquanto a aba estiver aberta). A leitura procura
// nos dois e a limpeza apaga dos dois. Depois de recarregar a página, o ApiClient renova o
// access token com o refresh token antes da primeira chamada autenticada.
const REFRESH_TOKEN_KEY = 'credly:auth:refresh:v1'
// Versões anteriores guardavam access e refresh tokens juntos neste item.
const LEGACY_TOKENS_KEY = 'credly:auth:tokens:v1'

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    return (kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage) ?? null
  } catch {
    return null // acesso ao armazenamento bloqueado pelo navegador
  }
}

function readRefreshToken(): string | null {
  try {
    return storage('local')?.getItem(REFRESH_TOKEN_KEY)
      || storage('session')?.getItem(REFRESH_TOKEN_KEY)
      || null
  } catch {
    return null
  }
}

function removeRefreshToken(kind: 'local' | 'session') {
  try {
    storage(kind)?.removeItem(REFRESH_TOKEN_KEY)
  } catch {
    // Armazenamento indisponível: não há nada persistido para apagar.
  }
}

// `token` nulo apaga das duas áreas (logout, sessão de demonstração). Com token, grava só
// na área escolhida e apaga a cópia da outra, para que trocar a preferência no próximo
// login nunca deixe um refresh token esquecido no localStorage.
function writeRefreshToken(token: string | null, rememberMe: boolean) {
  const target = rememberMe ? 'local' : 'session'
  removeRefreshToken(rememberMe ? 'session' : 'local')
  if (!token) {
    removeRefreshToken(target)
    return
  }
  try {
    storage(target)?.setItem(REFRESH_TOKEN_KEY, token)
  } catch {
    // Armazenamento indisponível: a sessão vale só até recarregar a página.
  }
}

for (const kind of ['local', 'session'] as const) {
  try { storage(kind)?.removeItem(LEGACY_TOKENS_KEY) } catch { /* armazenamento indisponível */ }
}

let accessToken: string | null = null
let refreshToken: string | null = readRefreshToken()
let demoUser: string | null = null
const clearListeners = new Set<ClearListener>()

export const tokenStore = {
  getAccessToken: () => accessToken,
  getRefreshToken: () => refreshToken,
  getDemoUser: () => demoUser,
  set(sessionTokens: SessionTokens) {
    accessToken = sessionTokens.accessToken
    refreshToken = sessionTokens.refreshToken
    demoUser = sessionTokens.demoUser ?? null
    // A sessão de demonstração nunca é persistida.
    writeRefreshToken(demoUser ? null : refreshToken, Boolean(sessionTokens.rememberMe))
  },
  setAccessToken(nextAccessToken: string) {
    if (refreshToken) accessToken = nextAccessToken
  },
  clear(reason?: ClearReason) {
    const hadSession = refreshToken !== null || accessToken !== null
    accessToken = null
    refreshToken = null
    demoUser = null
    writeRefreshToken(null, false)
    if (hadSession) clearListeners.forEach((listener) => listener(reason))
  },
  // Basta o refresh token: após recarregar, o access token ainda será renovado.
  hasSession: () => Boolean(refreshToken),
  subscribeToClear(listener: ClearListener) {
    clearListeners.add(listener)
    return () => {
      clearListeners.delete(listener)
    }
  },
}

export type { ClearReason, SessionTokens }
