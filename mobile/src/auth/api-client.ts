import type { ApiAccessTokenResponse, ApiErrorBody, ApiRefreshRequest } from '../api/contract'
import { ApiError, ApiUnavailableError, InvalidCredentialsError, isRefreshRejection, SessionExpiredError } from './errors'
import { secureTokenStore } from './secure-token-store'
import type { TokenStorage } from './types'

type RequestOptions = RequestInit & {
  authenticated?: boolean
  retryAfterRefresh?: boolean
  timeoutMs?: number
}

type ErrorBody = ApiErrorBody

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

function errorMessage(status: number, body: ErrorBody) {
  const detail = detailText(body.detail)
  if (status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.'
  if (detail) return detail
  if (status === 422) return 'Confira os dados informados e tente novamente.'
  if (status === 503) return 'O serviço está temporariamente indisponível. Tente novamente em instantes.'
  return 'Não foi possível concluir a solicitação.'
}

export class MobileApiClient {
  private refreshInFlight: Promise<void> | null = null

  constructor(
    private readonly baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8000',
    private readonly storage: TokenStorage = secureTokenStore,
    // Wrapper, not `fetch` itself: on the web, calling it as `this.fetcher()` throws
    // "Illegal invocation" because fetch must be invoked on the global object.
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly timeoutMs = 10_000,
  ) {}

  private async parseError(response: Response): Promise<never> {
    let body: ErrorBody = {}
    try {
      body = await response.json() as ErrorBody
    } catch {
      // Responses without JSON receive a safe generic message.
    }
    if (response.status === 401) throw new InvalidCredentialsError()
    throw new ApiError(errorMessage(response.status, body), response.status)
  }

  private async rawRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { authenticated, retryAfterRefresh, timeoutMs, ...requestInit } = options
    const headers = new Headers(options.headers)
    let requestAccessToken: string | null = null
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    if (authenticated) {
      requestAccessToken = await this.storage.getAccessToken()
      if (requestAccessToken) headers.set('Authorization', `Bearer ${requestAccessToken}`)
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs ?? this.timeoutMs)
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
      clearTimeout(timeout)
    }

    if (
      response.status === 401 &&
      authenticated &&
      retryAfterRefresh !== false &&
      await this.storage.getRefreshToken()
    ) {
      const latestAccessToken = await this.storage.getAccessToken()
      if (requestAccessToken && latestAccessToken && latestAccessToken !== requestAccessToken) {
        return this.rawRequest<T>(path, { ...options, retryAfterRefresh: false })
      }
      await this.refreshAccessToken()
      return this.rawRequest<T>(path, { ...options, retryAfterRefresh: false })
    }

    if (response.status === 401 && authenticated && retryAfterRefresh === false) {
      await this.storage.clear()
      throw new SessionExpiredError()
    }

    if (!response.ok) return this.parseError(response)
    if (response.status === 204) return undefined as T
    try {
      return await response.json() as T
    } catch {
      throw new ApiError('A API retornou uma resposta inesperada.', 502)
    }
  }

  private async refreshAccessToken() {
    if (this.refreshInFlight) return this.refreshInFlight

    const operation = (async () => {
      const refreshToken = await this.storage.getRefreshToken()
      if (!refreshToken) throw new InvalidCredentialsError()

      try {
        const refreshBody: ApiRefreshRequest = { refresh_token: refreshToken }
        const response = await this.rawRequest<ApiAccessTokenResponse>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify(refreshBody),
          retryAfterRefresh: false,
        })
        await this.storage.setAccessToken(response.access_token)
      } catch (error) {
        // Rede fora, timeout ou 5xx não invalidam o refresh token: sem conexão o app não
        // pode perder a sessão. Só a recusa definitiva do servidor apaga os tokens.
        if (isRefreshRejection(error)) await this.storage.clear()
        throw error
      }
    })()

    // Register the operation before the asynchronous secure-storage read so
    // simultaneous 401 responses share one refresh request.
    this.refreshInFlight = operation

    try {
      await operation
    } finally {
      if (this.refreshInFlight === operation) this.refreshInFlight = null
    }
  }

  request<T>(path: string, options: RequestOptions = {}) {
    return this.rawRequest<T>(path, options)
  }
}

// Uma única instância coordena o refresh de requisições simultâneas do app.
export const mobileApiClient = new MobileApiClient()
