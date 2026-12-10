type SessionTokens = {
  accessToken: string
  // JSON do usuário da sessão de demonstração (só existe com VITE_DEMO_MODE=true).
  demoUser?: string
}

// Por que a sessão foi limpa: 'expired' quando o servidor deixou de aceitá-la (a tela de login
// avisa "Sua sessão expirou"); sem motivo é saída voluntária ou descarte local.
type ClearReason = 'expired'
type ClearListener = (reason?: ClearReason) => void

// O painel não guarda refresh token em lugar nenhum que o JavaScript alcance. O servidor o
// entrega num cookie httpOnly (path restrito à rota de refresh), que só o navegador envia, e o
// JavaScript guarda apenas o access token, em memória. Nada vai para localStorage nem sessionStorage.
//
// Depois de recarregar a página não há access token; o indício de que ainda existe sessão é o
// cookie legível `credly_csrf`, que o servidor grava e apaga junto com o refresh token (mesma
// duração: persistente com "Manter-me conectado", de sessão sem ele). O ApiClient então renova o
// access token pelo cookie antes da primeira chamada autenticada e devolve esse mesmo valor no
// cabeçalho X-CSRF-Token.
const CSRF_COOKIE = 'credly_csrf'
// Versões anteriores guardavam o refresh token no Web Storage (e, antes, access + refresh juntos).
// O item é apagado ao carregar; a sessão antiga não é migrada (a pessoa entra de novo).
const LEGACY_STORAGE_KEYS = ['credly:auth:refresh:v1', 'credly:auth:tokens:v1']

for (const kind of ['localStorage', 'sessionStorage'] as const) {
  try {
    for (const key of LEGACY_STORAGE_KEYS) globalThis[kind]?.removeItem(key)
  } catch {
    // Armazenamento bloqueado pelo navegador: não há nada que o painel tenha gravado.
  }
}

function readCookie(name: string): string | null {
  try {
    for (const part of globalThis.document?.cookie.split(';') ?? []) {
      const separator = part.indexOf('=')
      if (separator > 0 && part.slice(0, separator).trim() === name) {
        return decodeURIComponent(part.slice(separator + 1).trim()) || null
      }
    }
  } catch {
    // Cookies bloqueados ou valor malformado: sem indício de sessão.
  }
  return null
}

let accessToken: string | null = null
let demoUser: string | null = null
// Depois de clear() o cookie legível pode durar até a resposta do logout chegar; enquanto não
// houver novo login, ele não conta como sessão (evita ressuscitar a sessão numa renovação em voo).
let ended = false
const clearListeners = new Set<ClearListener>()

export const tokenStore = {
  getAccessToken: () => accessToken,
  getDemoUser: () => demoUser,
  // Token CSRF da sessão do navegador, a devolver em X-CSRF-Token no refresh e no logout.
  getCsrfToken: () => readCookie(CSRF_COOKIE),
  set(sessionTokens: SessionTokens) {
    accessToken = sessionTokens.accessToken
    demoUser = sessionTokens.demoUser ?? null
    ended = false
  },
  setAccessToken(nextAccessToken: string) {
    if (!ended) accessToken = nextAccessToken
  },
  clear(reason?: ClearReason) {
    const hadSession = tokenStore.hasSession()
    accessToken = null
    demoUser = null
    ended = true
    if (hadSession) clearListeners.forEach((listener) => listener(reason))
  },
  // Com o access token em memória ou, após recarregar, com o cookie de sessão do servidor.
  // A sessão de demonstração nunca depende do cookie.
  hasSession: () => !ended && (
    accessToken !== null || (demoUser === null && readCookie(CSRF_COOKIE) !== null)
  ),
  subscribeToClear(listener: ClearListener) {
    clearListeners.add(listener)
    return () => {
      clearListeners.delete(listener)
    }
  },
}

export type { ClearReason, SessionTokens }
