import type { SessionTokens, TokenStorage } from '../auth/types'

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Storage de tokens em memória; `rotate` troca o par como o `SecureTokenStore` faz. */
export class MemoryTokenStorage implements TokenStorage {
  tokens: SessionTokens | null = null
  listeners = new Set<() => void>()
  clear = jest.fn(async () => {
    const hadSession = this.tokens !== null
    this.tokens = null
    if (hadSession) this.listeners.forEach((listener) => listener())
  })
  async hydrate() {}
  async getAccessToken() { return this.tokens?.accessToken ?? null }
  async getRefreshToken() { return this.tokens?.refreshToken ?? null }
  async set(tokens: SessionTokens) { this.tokens = tokens }
  rotate = jest.fn(async (tokens: SessionTokens) => {
    if (this.tokens) this.tokens = { ...tokens }
  })
  async hasSession() { return this.tokens !== null }
  subscribeToClear(listener: () => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
}

export const initialTokens: SessionTokens = { accessToken: 'access-0', refreshToken: 'refresh-0' }

/**
 * Servidor falso com a rotação do `/auth/refresh`: cada refresh vale uma única vez e
 * reapresentá-lo derruba a sessão (tudo passa a responder 401), como no backend.
 * `respond` atende as rotas autenticadas; sem ele, devolve `{ ok: true }`.
 */
export function rotatingServer(respond: (url: URL, init?: RequestInit) => unknown = () => ({ ok: true })) {
  let generation = 0
  let validAccess: string | null = initialTokens.accessToken
  let validRefresh = initialTokens.refreshToken
  const server = {
    revoked: false,
    refreshesSeen: [] as string[],
    /** O access atual deixa de valer (expirou): o próximo uso leva 401. */
    expireAccess() { validAccess = null },
    fetcher: jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      if (url.pathname === '/auth/refresh') {
        const { refresh_token: presented } = JSON.parse(String(init?.body)) as { refresh_token: string }
        server.refreshesSeen.push(presented)
        await Promise.resolve()
        if (server.revoked || presented !== validRefresh) {
          server.revoked = true
          return jsonResponse({ detail: 'Refresh token inválido' }, 401)
        }
        generation += 1
        validAccess = `access-${generation}`
        validRefresh = `refresh-${generation}`
        return jsonResponse({ access_token: validAccess, refresh_token: validRefresh, token_type: 'bearer', expires_in: 300 })
      }
      const authorization = (init?.headers as Headers | undefined)?.get('Authorization')
      if (server.revoked || !validAccess || authorization !== `Bearer ${validAccess}`) {
        return jsonResponse({ detail: 'expired' }, 401)
      }
      return jsonResponse(respond(url, init))
    }),
  }
  return server
}
