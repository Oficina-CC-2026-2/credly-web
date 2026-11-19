import { ApiError, ApiUnavailableError, InvalidCredentialsError, isRefreshRejection, SessionExpiredError } from './auth-errors'
import { DEMO_REFRESH_TOKEN } from './demo-mode'
import { tokenStore } from './token-store'

type RequestOptions = RequestInit & {
  authenticated?: boolean
  retryAfterRefresh?: boolean
  timeoutMs?: number
}

type ErrorBody = { detail?: string | Array<{ msg?: string; loc?: Array<string | number> }> }
type RefreshResponse = { access_token: string }

let refreshInFlight: Promise<void> | null = null

// `detail` é texto simples na maioria dos erros e uma lista `{loc, msg}` no 422.
function detailText(detail: ErrorBody['detail']): string | null {
  if (typeof detail === 'string') return detail.trim() || null
  if (!Array.isArray(detail)) return null
  const parts = detail.flatMap((item) => {
    if (!item?.msg) return []
    const field = (item.loc ?? []).filter((part) => part !== 'body' && part !== 'query').join('.')
    return [field ? `${field}: ${item.msg}` : item.msg]
  })
  return parts.length ? parts.join('; ') : null
}

// A sessão de demonstração tem um refresh token fictício que a API não conhece.
function hasRealRefreshToken() {
  const refreshToken = tokenStore.getRefreshToken()
  return Boolean(refreshToken) && refreshToken !== DEMO_REFRESH_TOKEN
}

function apiMessage(status: number, body: ErrorBody): string {
  const detail = detailText(body.detail)
  if (status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.'
  if (detail) return detail
  if (status === 403) return 'Você não tem permissão para realizar esta ação.'
  if (status === 422) return 'Confira os dados informados e tente novamente.'
  if (status === 503) return 'O serviço está temporariamente indisponível. Tente novamente em instantes.'
  return 'Não foi possível concluir a solicitação.'
}

export class ApiClient {
  constructor(
    private readonly baseUrl = import.meta.env.VITE_API_BASE_URL || '/api',
    private readonly fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
    private readonly timeoutMs = 10_000,
  ) {}

  private async parseError(response: Response): Promise<never> {
    let body: ErrorBody = {}
    try { body = await response.json() as ErrorBody } catch { /* resposta sem JSON */ }
    if (response.status === 401) throw new InvalidCredentialsError()
    const retryAfter = Number(response.headers.get('Retry-After')) || undefined
    throw new ApiError(apiMessage(response.status, body), response.status, retryAfter)
  }

  private async rawRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { authenticated, retryAfterRefresh, timeoutMs, ...requestInit } = options
    const headers = new Headers(options.headers)
    let requestAccessToken: string | null = null
    // FormData (upload de CSV) define o Content-Type com o boundary; só o JSON recebe o cabeçalho manual.
    if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json')
    }
    if (authenticated) {
      // Após recarregar a página só o refresh token foi persistido: renova antes de chamar.
      if (!tokenStore.getAccessToken() && retryAfterRefresh !== false && hasRealRefreshToken()) {
        await this.refreshAccessToken()
      }
      requestAccessToken = tokenStore.getAccessToken()
      if (requestAccessToken) headers.set('Authorization', `Bearer ${requestAccessToken}`)
    }

    const controller = new AbortController()
    const abortFromCaller = () => controller.abort(options.signal?.reason)
    options.signal?.addEventListener('abort', abortFromCaller, { once: true })
    const timeout = globalThis.setTimeout(() => controller.abort('timeout'), timeoutMs ?? this.timeoutMs)
    let response: Response
    try {
      response = await this.fetcher(`${this.baseUrl}${path}`, {
        ...requestInit,
        headers,
        signal: controller.signal,
      })
    } catch {
      throw new ApiUnavailableError()
    } finally {
      globalThis.clearTimeout(timeout)
      options.signal?.removeEventListener('abort', abortFromCaller)
    }

    if (
      response.status === 401 &&
      authenticated &&
      retryAfterRefresh !== false &&
      hasRealRefreshToken()
    ) {
      const latestAccessToken = tokenStore.getAccessToken()
      if (requestAccessToken && latestAccessToken && latestAccessToken !== requestAccessToken) {
        return this.rawRequest<T>(path, { ...options, retryAfterRefresh: false })
      }
      await this.refreshAccessToken()
      return this.rawRequest<T>(path, { ...options, retryAfterRefresh: false })
    }

    // 401 numa chamada autenticada que não pode (mais) ser renovada: o servidor recusou a
    // sessão mesmo com o token novo (usuário desativado, sessão revogada, tenant suspenso).
    // Não é "E-mail ou senha inválidos": encerra a sessão local, o que leva ao login do perfil.
    if (response.status === 401 && authenticated) {
      tokenStore.clear('expired')
      throw new SessionExpiredError()
    }

    if (!response.ok) return this.parseError(response)
    if (response.status === 204) return undefined as T
    try {
      const text = await response.text()
      // 202/200 sem corpo (ex.: POST /auth/password/forgot) é sucesso sem conteúdo.
      if (!text.trim()) return undefined as T
      return JSON.parse(text) as T
    } catch {
      throw new ApiError('A API retornou uma resposta inesperada.', 502)
    }
  }

  private async refreshAccessToken(): Promise<void> {
    if (refreshInFlight) return refreshInFlight
    const refreshToken = tokenStore.getRefreshToken()
    if (!refreshToken) throw new SessionExpiredError()

    refreshInFlight = (async () => {
      try {
        const response = await this.rawRequest<RefreshResponse>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: refreshToken }),
          retryAfterRefresh: false,
        })
        tokenStore.setAccessToken(response.access_token)
      } catch (error) {
        // Rede fora, timeout ou 5xx não invalidam o refresh token (7 dias): só o apaga
        // quando o servidor o recusa de forma definitiva.
        if (isRefreshRejection(error)) {
          tokenStore.clear('expired')
          throw new SessionExpiredError()
        }
        throw error
      } finally {
        refreshInFlight = null
      }
    })()

    return refreshInFlight
  }

  request<T>(path: string, options: RequestOptions = {}) {
    return this.rawRequest<T>(path, options)
  }
}
