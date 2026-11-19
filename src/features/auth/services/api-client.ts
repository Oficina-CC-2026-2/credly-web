import { ApiError, ApiUnavailableError, InvalidCredentialsError } from './auth-errors'
import { DEMO_REFRESH_TOKEN } from './demo-mode'
import { tokenStore } from './token-store'

type RequestOptions = RequestInit & {
  authenticated?: boolean
  retryAfterRefresh?: boolean
}

type ErrorBody = { detail?: string | Array<{ msg?: string }> }
type RefreshResponse = { access_token: string }

let refreshInFlight: Promise<void> | null = null

// A sessão de demonstração tem um refresh token fictício que a API não conhece.
function hasRealRefreshToken() {
  const refreshToken = tokenStore.getRefreshToken()
  return Boolean(refreshToken) && refreshToken !== DEMO_REFRESH_TOKEN
}

function apiMessage(status: number, body: ErrorBody): string {
  if (status === 403) return 'Você não tem permissão para realizar esta ação.'
  if (status === 422) return 'Confira os dados informados e tente novamente.'
  if (status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.'
  if (status === 503) return 'A autenticação está temporariamente indisponível.'
  if (typeof body.detail === 'string') return body.detail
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
    const { authenticated, retryAfterRefresh, ...requestInit } = options
    const headers = new Headers(options.headers)
    let requestAccessToken: string | null = null
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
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
    const timeout = globalThis.setTimeout(() => controller.abort('timeout'), this.timeoutMs)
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

    if (!response.ok) return this.parseError(response)
    if (response.status === 204) return undefined as T
    try {
      return await response.json() as T
    } catch {
      throw new ApiError('A API retornou uma resposta inesperada.', 502)
    }
  }

  private async refreshAccessToken(): Promise<void> {
    if (refreshInFlight) return refreshInFlight
    const refreshToken = tokenStore.getRefreshToken()
    if (!refreshToken) throw new InvalidCredentialsError()

    refreshInFlight = (async () => {
      try {
        const response = await this.rawRequest<RefreshResponse>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: refreshToken }),
          retryAfterRefresh: false,
        })
        tokenStore.setAccessToken(response.access_token)
      } catch (error) {
        tokenStore.clear()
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
