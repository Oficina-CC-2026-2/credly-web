import { ApiError, ApiUnavailableError, InvalidCredentialsError } from './errors'
import { secureTokenStore } from './secure-token-store'
import type { TokenStorage } from './types'
import type { components } from '../api/generated'

type RequestOptions = RequestInit & {
  authenticated?: boolean
  retryAfterRefresh?: boolean
}

type RefreshResponse = components['schemas']['AccessTokenResponse']

type ErrorBody = {
  detail?: string | Array<{ msg?: string }>
}

function errorMessage(status: number, body: ErrorBody) {
  if (status === 403) return 'Você não tem permissão para realizar esta ação. Verifique seu acesso com o administrador.'
  if (status === 422 && typeof body.detail !== 'string') {
    const details = Array.isArray(body.detail) ? body.detail.map((item) => item.msg).filter(Boolean).join('; ') : ''
    return details ? `Confira os dados: ${details}` : 'Confira os dados informados e tente novamente.'
  }
  if (status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.'
  if (status === 503) return 'A autenticação está temporariamente indisponível.'
  if (typeof body.detail === 'string') return body.detail
  return 'Não foi possível concluir a solicitação.'
}

export class MobileApiClient {
  private refreshInFlight: Promise<void> | null = null

  constructor(
    private readonly baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8000',
    private readonly storage: TokenStorage = secureTokenStore,
    private readonly fetcher: typeof fetch = fetch,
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
    const { authenticated, retryAfterRefresh, ...requestInit } = options
    const headers = new Headers(options.headers)
    let requestAccessToken: string | null = null
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    if (authenticated) {
      requestAccessToken = await this.storage.getAccessToken()
      if (requestAccessToken) headers.set('Authorization', `Bearer ${requestAccessToken}`)
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    let response: Response
    try {
      response = await this.fetcher(`${this.baseUrl.replace(/\/+$/, '')}${path}`, {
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

    if (response.status === 401 && authenticated) {
      await this.storage.clear()
      throw new InvalidCredentialsError('Sua sessão expirou. Entre novamente.')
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
        const response = await this.rawRequest<RefreshResponse>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: refreshToken } satisfies components['schemas']['RefreshRequest']),
          retryAfterRefresh: false,
        })
        if (typeof response.access_token !== 'string' || !response.access_token) {
          throw new ApiError('A API retornou uma renovação de sessão inválida.', 502)
        }
        await this.storage.setAccessToken(response.access_token)
      } catch (error) {
        // Falha de rede/5xx não prova expiração: mantenha o refresh seguro para tentar de novo.
        if (error instanceof InvalidCredentialsError || (error instanceof ApiError && [401, 403].includes(error.status))) {
          await this.storage.clear()
        }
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
